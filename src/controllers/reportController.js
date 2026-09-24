import * as XLSX from 'xlsx';
import CommercialInvoice from '../models/CommercialInvoice.js';
import Buyer from '../models/Buyer.js';
import config from '../config/env.js';

const formatDateInTimezone = (value) => {
  if (!value) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: config.timezone || 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date(value)).reduce((result, part) => ({ ...result, [part.type]: part.value }), {});
  return `${parts.year}-${parts.month}-${parts.day}`;
};

// Helper to filter by dashboard-like params
const buildQuery = async (q) => {
  const {
    search = '',
    buyerId = '',
    logisticsStatus = '', // comma-separated
    accountingStatus = '', // comma-separated
    shipDateFrom,
    shipDateTo,
    ciDateFrom,
    ciDateTo,
    uploadDateFrom,
    uploadDateTo
  } = q || {};

  const query = {};

  if (buyerId) query.buyer = buyerId;

  if (logisticsStatus) {
    const list = String(logisticsStatus).split(',').map(s => s.trim()).filter(Boolean);
    if (list.length > 0) query.logisticsStatus = { $in: list };
  }

  if (accountingStatus) {
    const list = String(accountingStatus).split(',').map(s => s.trim()).filter(Boolean);
    if (list.length > 0) query.accountingStatus = { $in: list };
  }

  if (shipDateFrom || shipDateTo) {
    query.shipDate = {};
    if (shipDateFrom) query.shipDate.$gte = new Date(shipDateFrom);
    if (shipDateTo) {
      const dt = new Date(shipDateTo); dt.setHours(23,59,59,999); query.shipDate.$lte = dt;
    }
  }
  if (ciDateFrom || ciDateTo) {
    query.ciDate = {};
    if (ciDateFrom) query.ciDate.$gte = new Date(ciDateFrom);
    if (ciDateTo) { const dt = new Date(ciDateTo); dt.setHours(23,59,59,999); query.ciDate.$lte = dt; }
  }
  if (uploadDateFrom || uploadDateTo) {
    query.uploadDate = {};
    if (uploadDateFrom) query.uploadDate.$gte = new Date(uploadDateFrom);
    if (uploadDateTo) { const dt = new Date(uploadDateTo); dt.setHours(23,59,59,999); query.uploadDate.$lte = dt; }
  }

  if (search && String(search).trim()) {
    const or = [];
    const n = parseInt(search);
    if (!isNaN(n)) or.push({ ciNumber: n });
    or.push({ poNumber: { $regex: search, $options: 'i' } });
    const buyers = await Buyer.find({ buyerName: { $regex: search, $options: 'i' } }, { _id: 1 });
    if (buyers.length > 0) or.push({ buyer: { $in: buyers.map(b => b._id) } });
    if (or.length > 0) query.$or = or;
  }

  return query;
};

const centsToNumber = (c) => Number(c || 0) / 100;

const detectSource = (d) => {
  if (d?.chargedByCiNumber || d?.chargedByPoNumber) {
    return d?.chargedByCiNumber ? `From CI #${d.chargedByCiNumber}` : `From CI (PO ${d.chargedByPoNumber})`;
  }
  // Per clarification: keep Custom as null in data, but label for report readability
  if (!d?.deductionId) return 'Custom';
  return 'Buyer Default';
};

export const exportDeductions = async (req, res) => {
  try {
    const query = await buildQuery(req.query);
    const cis = await CommercialInvoice.find(query)
      .populate('buyer', 'buyerName')
      .select('ciNumber poNumber buyer uploadDate shipDate ciDate deductions');

    const byNameCharged = new Map();
    const byNamePending = new Map();
    const listCharged = [];
    const listPending = [];

    for (const ci of cis) {
      const deds = Array.isArray(ci.deductions) ? ci.deductions : [];
      for (const d of deds) {
        const name = d?.deductionName || 'N/A';
        const amt = centsToNumber(typeof d.amountDeducted === 'number' ? d.amountDeducted : Number(d.amountDeducted || 0));
        const row = {
          deductionName: name,
          ciNumber: ci.ciNumber,
          poNumber: ci.poNumber || '',
          buyer: ci.buyer?.buyerName || '',
          uploadDate: formatDateInTimezone(ci.uploadDate),
          shipDate: formatDateInTimezone(ci.shipDate),
          ciDate: formatDateInTimezone(ci.ciDate),
          percentage: typeof d.percentage === 'number' ? d.percentage : Number((String(d.percentage||'').replace('%','').trim())||0),
          amount: amt,
          source: detectSource(d)
        };
        if (d?.charged) {
          // totals
          byNameCharged.set(name, (byNameCharged.get(name)||0) + amt);
          listCharged.push(row);
        } else {
          byNamePending.set(name, (byNamePending.get(name)||0) + amt);
          listPending.push(row);
        }
      }
    }

    // Build display data
    // We must hide rows that were imported FROM CI but ended up labeled as Custom in the target CI
    // Pattern: deductionName starts with 'CI#-' and source === 'Custom'
    const isImportedCustom = (row) => String(row?.deductionName || '').startsWith('CI#-') && row?.source === 'Custom';
    const listChargedDisplay = listCharged.filter(r => !isImportedCustom(r));

    // Total Deducted (display) should aggregate only from filtered charged rows
    const totalsByNameDisplay = new Map();
    for (const r of listChargedDisplay) {
      totalsByNameDisplay.set(r.deductionName, (totalsByNameDisplay.get(r.deductionName) || 0) + Number(r.amount || 0));
    }
    const sheet1 = Array.from(totalsByNameDisplay.entries()).map(([deductionName, totalAmount]) => ({ deductionName, totalAmount }));
    const sheet2 = Array.from(byNamePending.entries()).map(([deductionName, totalAmount]) => ({ deductionName, totalAmount }));

    // Build filter header rows (for inclusion in each sheet)
    const {
      search = '',
      buyerId = '',
      logisticsStatus = '',
      accountingStatus = '',
      shipDateFrom = '',
      shipDateTo = '',
      ciDateFrom = '',
      ciDateTo = '',
      uploadDateFrom = '',
      uploadDateTo = '',
      sortBy = '',
      sortDir = ''
    } = req.query || {};
    let buyerName = '';
    if (buyerId) {
      try {
        const b = await Buyer.findById(buyerId).select('buyerName');
        buyerName = b?.buyerName || '';
      } catch {}
    }

    const filterRows = [
      ['Filters'],
      ['Search', String(search || '')],
      ['Buyer', buyerName || (buyerId ? buyerId : 'All Buyers')],
      ['Logistics Status', String(logisticsStatus || 'All')],
      ['Accounting Status', String(accountingStatus || 'All')],
      ['Ship Date From', String(shipDateFrom || '')],
      ['Ship Date To', String(shipDateTo || '')],
      ['CI Date From', String(ciDateFrom || '')],
      ['CI Date To', String(ciDateTo || '')],
      ['Upload Date From', String(uploadDateFrom || '')],
      ['Upload Date To', String(uploadDateTo || '')],
      ['Sort', [sortBy, sortDir].filter(Boolean).join(' ') || ''],
      []
    ];

    // Attempt styled export using exceljs; fallback to xlsx if not available
    let usedExcelJS = false;
    try {
      // Dynamic import to avoid hard dependency when not installed
      const excelJsSpecifier = 'exceljs';
      // @ts-ignore - runtime dynamic import
      const ExcelJSmod = await import(excelJsSpecifier);
      const ExcelJS = ExcelJSmod?.Workbook ? ExcelJSmod : (ExcelJSmod.default?.Workbook ? ExcelJSmod.default : null);
      if (ExcelJS) {
        usedExcelJS = true;
        const wb = new ExcelJS.Workbook();

        const addSheet = (title, rows, columns) => {
          const ws = wb.addWorksheet(title);
          // Header: filters
          filterRows.forEach((r, idx) => {
            const row = ws.addRow(r);
            if (idx === 0) row.font = { bold: true, size: 12 };
            if (idx > 0 && r[0]) row.getCell(1).font = { bold: true };
          });
          ws.addRow([]);
          // Table header
          const header = ws.addRow(columns.map(c => c.header));
          header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
          header.alignment = { vertical: 'middle', horizontal: 'center' };
          header.height = 20;
          header.eachCell(cell => {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1976D2' } };
            cell.border = {
              top: { style: 'thin', color: { argb: 'FFB0BEC5' } },
              left: { style: 'thin', color: { argb: 'FFB0BEC5' } },
              bottom: { style: 'thin', color: { argb: 'FF90A4AE' } },
              right: { style: 'thin', color: { argb: 'FFB0BEC5' } }
            };
          });
          // Column widths
          ws.columns = columns.map(c => ({ width: c.width || 18 }));
          // Data rows + zebra
          const currencyFmt = '$#,##0.00';
          let idx = 0;
          rows.forEach(r => {
            const row = ws.addRow(columns.map(c => r[c.key]));
            if (title !== 'Total Deductions Deducted' && title !== 'Total Pending Deductions') {
              // Numeric formats for amount columns
              const amountColIdx = columns.findIndex(c => c.key === 'amount' || c.key === 'totalAmount');
              if (amountColIdx >= 0) row.getCell(amountColIdx + 1).numFmt = currencyFmt;
            } else {
              const totalIdx = columns.findIndex(c => c.key === 'totalAmount');
              if (totalIdx >= 0) row.getCell(totalIdx + 1).numFmt = currencyFmt;
            }
            row.eachCell(cell => {
              cell.border = {
                top: { style: 'hair', color: { argb: 'FFCFD8DC' } },
                left: { style: 'hair', color: { argb: 'FFCFD8DC' } },
                bottom: { style: 'hair', color: { argb: 'FFCFD8DC' } },
                right: { style: 'hair', color: { argb: 'FFCFD8DC' } }
              };
            });
            if (idx % 2 === 1) {
              row.eachCell(cell => { cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5F5F5' } }; });
            }
            idx += 1;
          });
          // Freeze header and add autofilter
          const tableHeaderRowIndex = filterRows.length + 2; // filters + blank + header
          ws.views = [{ state: 'frozen', ySplit: tableHeaderRowIndex }];
          ws.autoFilter = { from: { row: tableHeaderRowIndex, column: 1 }, to: { row: tableHeaderRowIndex, column: columns.length } };
          return ws;
        };

        // Compose sheets with columns
        addSheet('Total Deductions Deducted', (sheet1.length ? sheet1 : [{ deductionName: '', totalAmount: 0 }]), [
          { header: 'Deduction Name', key: 'deductionName', width: 30 },
          { header: 'Total Amount ($)', key: 'totalAmount', width: 20 }
        ]);
        addSheet('Total Pending Deductions', (sheet2.length ? sheet2 : [{ deductionName: '', totalAmount: 0 }]), [
          { header: 'Deduction Name', key: 'deductionName', width: 30 },
          { header: 'Total Amount ($)', key: 'totalAmount', width: 20 }
        ]);
        addSheet('CIs Pending Deductions', (listPending.length ? listPending : [{ deductionName: '', ciNumber: '', poNumber: '', buyer: '', uploadDate: '', shipDate: '', ciDate: '', percentage: 0, amount: 0, source: '' }]), [
          { header: 'Deduction Name', key: 'deductionName', width: 30 },
          { header: 'CI#', key: 'ciNumber', width: 12 },
          { header: 'PO#', key: 'poNumber', width: 18 },
          { header: 'Buyer', key: 'buyer', width: 24 },
          { header: 'Upload Date', key: 'uploadDate', width: 14 },
          { header: 'Ship Date', key: 'shipDate', width: 14 },
          { header: 'CI Date', key: 'ciDate', width: 14 },
          { header: 'Percentage', key: 'percentage', width: 14 },
          { header: 'Amount ($)', key: 'amount', width: 18 },
          { header: 'Source', key: 'source', width: 22 }
        ]);
        addSheet('CIs Deducted Deductions', (listChargedDisplay.length ? listChargedDisplay : [{ deductionName: '', ciNumber: '', poNumber: '', buyer: '', uploadDate: '', shipDate: '', ciDate: '', percentage: 0, amount: 0, source: '' }]), [
          { header: 'Deduction Name', key: 'deductionName', width: 30 },
          { header: 'CI#', key: 'ciNumber', width: 12 },
          { header: 'PO#', key: 'poNumber', width: 18 },
          { header: 'Buyer', key: 'buyer', width: 24 },
          { header: 'Upload Date', key: 'uploadDate', width: 14 },
          { header: 'Ship Date', key: 'shipDate', width: 14 },
          { header: 'CI Date', key: 'ciDate', width: 14 },
          { header: 'Percentage', key: 'percentage', width: 14 },
          { header: 'Amount ($)', key: 'amount', width: 18 },
          { header: 'Source', key: 'source', width: 22 }
        ]);

        const buf = await wb.xlsx.writeBuffer();

        const now = new Date();
        const pad = (n) => String(n).padStart(2, '0');
        const fname = `deductions_report_${now.getFullYear()}${pad(now.getMonth()+1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}.xlsx`;

        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename="${fname}"`);
        return res.status(200).send(Buffer.from(buf));
      }
    } catch (e) {
      // ignore and fallback
    }

    // Fallback: original xlsx export (add filter rows as a simple header on each sheet, no styling)
    const wb = XLSX.utils.book_new();
    const aoa1 = [...filterRows, ['Deduction Name', 'Total Amount'], ...((sheet1.length ? sheet1 : [{ deductionName: '', totalAmount: 0 }]).map(r => [r.deductionName, r.totalAmount]))];
    const aoa2 = [...filterRows, ['Deduction Name', 'Total Amount'], ...((sheet2.length ? sheet2 : [{ deductionName: '', totalAmount: 0 }]).map(r => [r.deductionName, r.totalAmount]))];
    const aoa3 = [...filterRows, ['Deduction Name','CI#','PO#','Buyer','Upload Date','Ship Date','CI Date','Percentage','Amount','Source'], ...((listPending.length ? listPending : [{ deductionName: '', ciNumber: '', poNumber: '', buyer: '', uploadDate: '', shipDate: '', ciDate: '', percentage: 0, amount: 0, source: '' }]).map(r => [r.deductionName, r.ciNumber, r.poNumber, r.buyer, r.uploadDate, r.shipDate, r.ciDate, r.percentage, r.amount, r.source]))];
    const aoa4 = [...filterRows, ['Deduction Name','CI#','PO#','Buyer','Upload Date','Ship Date','CI Date','Percentage','Amount','Source'], ...((listChargedDisplay.length ? listChargedDisplay : [{ deductionName: '', ciNumber: '', poNumber: '', buyer: '', uploadDate: '', shipDate: '', ciDate: '', percentage: 0, amount: 0, source: '' }]).map(r => [r.deductionName, r.ciNumber, r.poNumber, r.buyer, r.uploadDate, r.shipDate, r.ciDate, r.percentage, r.amount, r.source]))];
    const ws1 = XLSX.utils.aoa_to_sheet(aoa1);
    const ws2 = XLSX.utils.aoa_to_sheet(aoa2);
    const ws3 = XLSX.utils.aoa_to_sheet(aoa3);
    const ws4 = XLSX.utils.aoa_to_sheet(aoa4);

    XLSX.utils.book_append_sheet(wb, ws1, 'Total Deductions Deducted');
    XLSX.utils.book_append_sheet(wb, ws2, 'Total Pending Deductions');
    XLSX.utils.book_append_sheet(wb, ws3, 'CIs Pending Deductions');
    XLSX.utils.book_append_sheet(wb, ws4, 'CIs Deducted Deductions');

    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const fname = `deductions_report_${now.getFullYear()}${pad(now.getMonth()+1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}.xlsx`;

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${fname}"`);
    return res.status(200).send(buf);
  } catch (error) {
    console.error('Export deductions error:', error);
    return res.status(500).json({ success: false, message: 'Failed to generate report' });
  }
};
