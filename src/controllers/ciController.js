import CommercialInvoice from '../models/CommercialInvoice.js';
import Counter from '../models/Counter.js';
import Buyer from '../models/Buyer.js';
import POAmountChangeLog from '../models/POAmountChangeLog.js';

export const getNextCINumber = async () => {
  const counter = await Counter.findOneAndUpdate(
    { name: 'ciNumber' },
    { $inc: { value: 1 } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
  
  return counter.value;
};

// GET /ci/pending-deductions?buyerId=...&search=...&excludeCiNumber=...
export const getPendingDeductions = async (req, res) => {
  try {
    const { buyerId, search = '', excludeCiNumber, accountingStatus = '' } = req.query;
    if (!buyerId) {
      return res.status(400).json({ success: false, message: 'buyerId is required' });
    }

    // Find all CIs for buyer, optionally filter by search (ciNumber or poNumber)
    const query = { buyer: buyerId };
    if (accountingStatus) {
      const list = String(accountingStatus)
        .split(',')
        .map(s => s.trim())
        .filter(Boolean);
      if (list.length > 0) query.accountingStatus = { $in: list };
    }
    if (search && String(search).trim()) {
      const or = [];
      const n = parseInt(search);
      if (!isNaN(n)) or.push({ ciNumber: n });
      or.push({ poNumber: { $regex: search, $options: 'i' } });
      if (or.length > 0) query.$or = or;
    }
    if (excludeCiNumber && !isNaN(parseInt(excludeCiNumber))) {
      query.ciNumber = { $ne: parseInt(excludeCiNumber) };
    }

    const cis = await CommercialInvoice.find(query).select('ciNumber poNumber accountingPoAmount deductions');

    const rows = [];
    for (const ci of cis) {
      const deds = Array.isArray(ci.deductions) ? ci.deductions : [];
      for (const d of deds) {
        if (!d || d.charged) continue; // only uncharged (pending)
        const pctRaw = d.percentage;
        let pctVal;
        if (typeof pctRaw === 'number') {
          pctVal = pctRaw;
        } else if (pctRaw !== undefined && pctRaw !== null) {
          const cleaned = String(pctRaw).replace('%', '').trim();
          const parsed = parseFloat(cleaned);
          pctVal = isNaN(parsed) ? 0 : parsed;
        } else {
          pctVal = 0;
        }

        rows.push({
          ciNumber: ci.ciNumber,
          poNumber: ci.poNumber,
          deductionName: d.deductionName,
          percentage: pctVal,
          // Convert stored cents to display units
          amountDeducted: (typeof d.amountDeducted === 'number' ? d.amountDeducted : Number(d.amountDeducted || 0)) / 100,
          sourceAccountingPoAmount: (typeof ci.accountingPoAmount === 'number' ? ci.accountingPoAmount : Number(ci.accountingPoAmount || 0)) / 100
        });
      }
    }

    // Sort by ciNumber desc then deductionName asc
    rows.sort((a, b) => (b.ciNumber - a.ciNumber) || String(a.deductionName).localeCompare(String(b.deductionName)));

    res.json({ success: true, data: { items: rows } });
  } catch (error) {
    console.error('Get pending deductions error:', error);
    res.status(500).json({ success: false, message: 'Failed to retrieve pending deductions' });
  }
};

export const getAllCIs = async (req, res) => {
  try {
    const {
      page = 1,
      pageSize = 10,
      search = '',
      buyerId = '',
      logisticsStatus = '', // comma-separated
      accountingStatus = '', // comma-separated
      sortBy = 'ciNumber',
      sortDir = 'desc'
    } = req.query;

    const limit = Math.max(parseInt(pageSize) || 10, 1);
    const pageNum = Math.max(parseInt(page) || 1, 1);

    const query = {};

    // Filters
    if (buyerId) {
      query.buyer = buyerId;
    }

    if (logisticsStatus) {
      const list = String(logisticsStatus)
        .split(',')
        .map(s => s.trim())
        .filter(Boolean);
      if (list.length > 0) query.logisticsStatus = { $in: list };
    }

    if (accountingStatus) {
      const list = String(accountingStatus)
        .split(',')
        .map(s => s.trim())
        .filter(Boolean);
      if (list.length > 0) query.accountingStatus = { $in: list };
    }

    // Date range filters (shipDate, ciDate, uploadDate)
    const { shipDateFrom, shipDateTo, ciDateFrom, ciDateTo, uploadDateFrom, uploadDateTo } = req.query;
    if (shipDateFrom || shipDateTo) {
      query.shipDate = {};
      if (shipDateFrom) query.shipDate.$gte = new Date(shipDateFrom);
      if (shipDateTo) {
        const dt = new Date(shipDateTo);
        dt.setHours(23, 59, 59, 999);
        query.shipDate.$lte = dt;
      }
    }
    if (ciDateFrom || ciDateTo) {
      query.ciDate = {};
      if (ciDateFrom) query.ciDate.$gte = new Date(ciDateFrom);
      if (ciDateTo) {
        const dt = new Date(ciDateTo);
        dt.setHours(23, 59, 59, 999);
        query.ciDate.$lte = dt;
      }
    }
    if (uploadDateFrom || uploadDateTo) {
      query.uploadDate = {};
      if (uploadDateFrom) query.uploadDate.$gte = new Date(uploadDateFrom);
      if (uploadDateTo) {
        const dt = new Date(uploadDateTo);
        dt.setHours(23, 59, 59, 999);
        query.uploadDate.$lte = dt;
      }
    }

    // Search by ciNumber, poNumber, or buyer name
    if (search && String(search).trim()) {
      const or = [];
      const n = parseInt(search);
      if (!isNaN(n)) {
        or.push({ ciNumber: n });
      }
      or.push({ poNumber: { $regex: search, $options: 'i' } });
      // buyerName: resolve matching buyers and OR by their ids
      const buyers = await Buyer.find({ buyerName: { $regex: search, $options: 'i' } }, { _id: 1 });
      if (buyers.length > 0) {
        or.push({ buyer: { $in: buyers.map(b => b._id) } });
      }
      if (or.length > 0) query.$or = or;
    }

    // Sorting (whitelist fields)
    const sortWhitelist = new Set(['ciNumber', 'poNumber', 'uploadDate', 'shipDate', 'logisticsAmountDue', 'accountingStatus', 'varianceAmount', 'dateReceived']);
    const sort = {};
    const sortField = sortWhitelist.has(String(sortBy)) ? String(sortBy) : 'ciNumber';
    sort[sortField] = String(sortDir).toLowerCase() === 'asc' ? 1 : -1;

    const skip = (pageNum - 1) * limit;

    const [items, total] = await Promise.all([
      CommercialInvoice.find(query)
        .populate('buyer', 'buyerName')
        .sort(sort)
        .skip(skip)
        .limit(limit),
      CommercialInvoice.countDocuments(query)
    ]);

    // Normalize accounting status for display: when Logistics is not DONE, force ON-HOLD
    const normalizedItems = items.map((doc) => {
      const obj = (typeof doc.toObject === 'function') ? doc.toObject() : doc;
      if (obj && obj.logisticsStatus !== 'DONE') {
        obj.accountingStatus = 'ON-HOLD';
      }
      return obj;
    });

    res.json({
      success: true,
      data: {
        items: normalizedItems,
        total,
        page: pageNum,
        pageSize: limit
      }
    });
  } catch (error) {
    console.error('Get all CIs error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve commercial invoices'
    });
  }
};

export const getCIById = async (req, res) => {
  try {
    const identifier = req.params.id;
    let ci;
    
    // Try to find by ciNumber first (if it's a number)
    if (!isNaN(identifier)) {
      ci = await CommercialInvoice.findOne({ ciNumber: Number(identifier) })
        .populate('buyer', 'buyerName')
        .populate('createdBy', 'firstName lastName email')
        .populate('updatedBy', 'firstName lastName email');
    }
    
    // If not found and looks like ObjectId, try by _id
    if (!ci && identifier.match(/^[0-9a-fA-F]{24}$/)) {
      ci = await CommercialInvoice.findById(identifier)
        .populate('buyer', 'buyerName')
        .populate('createdBy', 'firstName lastName email')
        .populate('updatedBy', 'firstName lastName email');
    }
    
    if (!ci) {
      return res.status(404).json({
        success: false,
        message: 'Commercial Invoice not found'
      });
    }
    
    res.json({
      success: true,
      data: {
        ci
      }
    });
  } catch (error) {
    console.error('Get CI by ID error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve commercial invoice'
    });
  }
};

export const createCI = async (req, res) => {
  try {
    const { buyer, poNumber } = req.body;
    
    if (!buyer) {
      return res.status(400).json({
        success: false,
        message: 'Buyer is required'
      });
    }
    
    if (!poNumber || !poNumber.trim()) {
      return res.status(400).json({
        success: false,
        message: 'PO Number is required'
      });
    }
    
    const buyerExists = await Buyer.findById(buyer);
    
    if (!buyerExists) {
      return res.status(404).json({
        success: false,
        message: 'Buyer not found'
      });
    }
    
    const ciNumber = await getNextCINumber();
    
    const ci = new CommercialInvoice({
      ciNumber,
      buyer,
      poNumber: poNumber.trim(),
      createdBy: req.user._id
    });
    
    await ci.save();
    
    const populatedCI = await CommercialInvoice.findById(ci._id)
      .populate('buyer', 'buyerName')
      .populate('createdBy', 'firstName lastName email');
    
    res.status(201).json({
      success: true,
      message: `Commercial Invoice #${ciNumber} created successfully`,
      data: {
        ci: populatedCI
      }
    });
  } catch (error) {
    console.error('Create CI error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create commercial invoice'
    });
  }
};

export const updateCI = async (req, res) => {
  try {
    const { buyer, poNumber } = req.body;
    
    const ci = await CommercialInvoice.findById(req.params.id);
    
    if (!ci) {
      return res.status(404).json({
        success: false,
        message: 'Commercial Invoice not found'
      });
    }
    
    if (buyer) {
      const buyerExists = await Buyer.findById(buyer);
      if (!buyerExists) {
        return res.status(404).json({
          success: false,
          message: 'Buyer not found'
        });
      }
      ci.buyer = buyer;
    }
    
    if (poNumber && poNumber.trim()) {
      ci.poNumber = poNumber.trim();
    }
    
    ci.updatedBy = req.user._id;
    
    await ci.save();
    
    const populatedCI = await CommercialInvoice.findById(ci._id)
      .populate('buyer', 'buyerName')
      .populate('createdBy', 'firstName lastName email')
      .populate('updatedBy', 'firstName lastName email');
    
    res.json({
      success: true,
      message: 'Commercial Invoice updated successfully',
      data: {
        ci: populatedCI
      }
    });
  } catch (error) {
    console.error('Update CI error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update commercial invoice'
    });
  }
};

export const deleteCI = async (req, res) => {
  try {
    const ci = await CommercialInvoice.findById(req.params.id);
    
    if (!ci) {
      return res.status(404).json({
        success: false,
        message: 'Commercial Invoice not found'
      });
    }
    
    await CommercialInvoice.findByIdAndDelete(req.params.id);
    
    res.json({
      success: true,
      message: `Commercial Invoice #${ci.ciNumber} deleted successfully`
    });
  } catch (error) {
    console.error('Delete CI error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete commercial invoice'
    });
  }
};
