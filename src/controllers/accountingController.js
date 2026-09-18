import CommercialInvoice from '../models/CommercialInvoice.js';
import Deduction from '../models/Deduction.js';
import AccountingChangeLog from '../models/AccountingChangeLog.js';

const calculateAccountingAmountDue = (accountingPoAmount, deductions) => {
  const totalChargedDeductions = deductions
    .filter(d => d.charged && !d.chargedByCiNumber)
    .reduce((sum, d) => sum + d.amountDeducted, 0);

  return accountingPoAmount - totalChargedDeductions;
};

export const getAccountingHistory = async (req, res) => {
  try {
    const ci = await CommercialInvoice.findById(req.params.id);
    if (!ci) {
      return res.status(404).json({ success: false, message: 'Commercial Invoice not found' });
    }
    const history = await AccountingChangeLog.find({ commercialInvoice: ci._id })
      .populate('changedBy', 'firstName lastName email')
      .sort({ changedAt: -1 });
    res.json({ success: true, data: { history } });
  } catch (error) {
    console.error('Get Accounting history error:', error);
    res.status(500).json({ success: false, message: 'Failed to retrieve Accounting history' });
  }
};

const calculatePendingDeductions = (deductions) => {
  return deductions
    .filter(d => !d.charged && !d.chargedByCiNumber)
    .reduce((sum, d) => sum + d.amountDeducted, 0);
};

const calculateNetAmount = (accountingAmountDue, bankCharges) => {
  return accountingAmountDue - bankCharges;
};

const calculateVarianceAmount = (actualPayment, netAmount) => {
  return actualPayment - netAmount;
};

const calculateOutstandingBalance = (netAmount, actualPayment) => {
  return netAmount - actualPayment;
};

const determineAccountingStatus = (ci, deductions) => {
  // Exclude source-charged rows from status computation
  const effective = deductions.filter(d => !d.chargedByCiNumber);
  const hasDeductions = effective.length > 0;
  const checkedCount = effective.filter(d => d.charged).length;
  const allChecked = hasDeductions && checkedCount === effective.length && effective.length > 0;
  const someChecked = hasDeductions && checkedCount > 0;
  const someUnchecked = hasDeductions && checkedCount < effective.length;

  // If there is an actual payment and no deductions are charged => No Deduction
  if (ci.actualPayment > 0 && hasDeductions && checkedCount === 0) return 'No Deduction';

  // Only consider Partially Deducted once processing has started (some checked and some unchecked)
  if (someChecked && someUnchecked) return 'Partially Deducted';

  // If all deductions are checked and there is an actual payment > 0 -> CLOSED
  if (allChecked && ci.actualPayment > 0) return 'CLOSED';

  // Otherwise, fall back to date-based statuses using UTC-normalized dates
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  if (ci.dueDate) {
    const dueDate = new Date(ci.dueDate);
    dueDate.setUTCHours(0, 0, 0, 0);
    return today.getTime() >= dueDate.getTime() ? 'Ready for Collection' : 'Waiting to Due';
  }
  return 'Waiting to Due';
};

export const initializeAccounting = async (req, res) => {
  try {
    const ci = await CommercialInvoice.findById(req.params.id);

    if (!ci) {
      return res.status(404).json({
        success: false,
        message: 'Commercial Invoice not found'
      });
    }

    // Initialize or sync accounting PO amount from logistics amount due
    const shouldSyncPoAmount =
      (ci.accountingPoAmount === 0 && ci.logisticsAmountDue > 0) ||
      (ci.logisticsStatus === 'DONE' && ci.accountingStatus === 'Waiting to Due');
    if (shouldSyncPoAmount) {
      ci.accountingPoAmount = ci.logisticsAmountDue;
    }

    // Create deduction snapshot if not already created
    if (ci.deductions.length === 0 && ci.buyer) {
      const buyerDeductions = await Deduction.find({
        buyers: ci.buyer,
        isActive: true
      });

      ci.deductions = buyerDeductions.map(deduction => ({
        deductionId: deduction._id,
        deductionName: deduction.deductionName,
        percentage: deduction.percentage,
        amountDeducted: Math.round((ci.accountingPoAmount * deduction.percentage) / 100),
        charged: false
      }));
    }

    // Calculate all amounts
    ci.accountingAmountDue = calculateAccountingAmountDue(ci.accountingPoAmount, ci.deductions);
    ci.pendingDeductions = calculatePendingDeductions(ci.deductions);
    ci.netAmount = calculateNetAmount(ci.accountingAmountDue, ci.bankCharges);
    ci.varianceAmount = calculateVarianceAmount(ci.actualPayment, ci.netAmount);
    ci.outstandingBalance = calculateOutstandingBalance(ci.netAmount, ci.actualPayment);
    ci.accountingStatus = determineAccountingStatus(ci, ci.deductions);

    ci.updatedBy = req.user._id;
    await ci.save();

    const populatedCI = await CommercialInvoice.findById(ci._id)
      .populate('buyer', 'buyerName')
      .populate('createdBy', 'firstName lastName email')
      .populate('updatedBy', 'firstName lastName email');

    res.json({
      success: true,
      message: 'Accounting section initialized successfully',
      data: {
        ci: populatedCI
      }
    });
  } catch (error) {
    console.error('Initialize accounting error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to initialize accounting section'
    });
  }
};

export const updateAccounting = async (req, res) => {
  try {
    const {
      deductions,
      bankCharges,
      actualPayment,
      dateReceived,
      accountingRemarks,
      accountingStatus
    } = req.body;

    const ci = await CommercialInvoice.findById(req.params.id);

    if (!ci) {
      return res.status(404).json({
        success: false,
        message: 'Commercial Invoice not found'
      });
    }

    // Snapshot previous values for audit
    const prev = {
      bankCharges: ci.bankCharges,
      actualPayment: ci.actualPayment,
      dateReceived: ci.dateReceived,
      accountingRemarks: ci.accountingRemarks,
      accountingStatus: ci.accountingStatus,
      deductions: (ci.deductions || []).map(d => (typeof d.toObject === 'function' ? d.toObject() : d))
    };

    // Update deductions (charged status and percentage), and allow adding new ones when not CLOSED
    if (deductions && Array.isArray(deductions)) {
      const makeKey = (d) => {
        const id = d && d.deductionId ? (typeof d.deductionId === 'string' ? d.deductionId : d.deductionId.toString()) : null;
        return id || `${d.deductionName}:${d.percentage}`;
      };

      // Build a lookup map from incoming payload using deductionId or a composite fallback
      const incomingMap = new Map();
      for (const d of deductions) {
        const key = makeKey(d);
        // Last write wins if duplicates
        incomingMap.set(key, d);
      }

      let changedAny = false;
      const deductionChangeLogs = [];
      const existingKeys = new Set();
      const newDeductions = [];
      for (const existing of ci.deductions) {
        const existingObj = typeof existing.toObject === 'function' ? existing.toObject() : existing;
        const key = makeKey(existingObj);
        existingKeys.add(key);
        const updated = incomingMap.get(key);
        let nextObj = { ...existingObj };
        // Deletion of an existing deduction
        if (updated && updated.remove === true) {
          // If this was an imported row, revert the source CI toggle
          const nameStr = String(existingObj.deductionName || '');
          const m = nameStr.match(/^CI#-(\d+),PO#-(.+)$/);
          if (m && m.length >= 3) {
            const srcCiNum = parseInt(m[1], 10);
            const tail = m[2]; // expected '<PO>-<OriginalName>' (PO may contain dashes)
            try {
              const source = await CommercialInvoice.findOne({ ciNumber: srcCiNum });
              if (source) {
                const poPrefix = `${source.poNumber}-`;
                const tailStr = String(tail || '');
                const matchesPo = tailStr.toLowerCase().startsWith(poPrefix.toLowerCase());
                const origName = matchesPo ? tailStr.substring(poPrefix.length) : tailStr;
                const origNameNorm = String(origName).trim().toLowerCase();
                let srcChanged = false;
                const updatedSrc = [];
                for (const sd of (source.deductions || [])) {
                  const so = typeof sd.toObject === 'function' ? sd.toObject() : sd;
                  const soNameNorm = String(so.deductionName || '').trim().toLowerCase();
                  const nameMatches = origNameNorm && soNameNorm === origNameNorm;
                  const pctOk = (existingObj.percentage === undefined || Number(so.percentage) === Number(existingObj.percentage));
                  if (matchesPo && nameMatches && pctOk) {
                    updatedSrc.push({ ...so, charged: false, chargedByCiNumber: undefined, chargedByPoNumber: undefined });
                    srcChanged = true;
                  } else {
                    updatedSrc.push(so);
                  }
                }
                if (srcChanged) {
                  source.deductions = updatedSrc;
                  // Recompute source CI amounts and status
                  source.accountingAmountDue = calculateAccountingAmountDue(source.accountingPoAmount, source.deductions);
                  source.pendingDeductions = calculatePendingDeductions(source.deductions);
                  source.netAmount = calculateNetAmount(source.accountingAmountDue, source.bankCharges);
                  source.varianceAmount = calculateVarianceAmount(source.actualPayment, source.netAmount);
                  source.outstandingBalance = calculateOutstandingBalance(source.netAmount, source.actualPayment);
                  source.accountingStatus = determineAccountingStatus(source, source.deductions);
                  await source.save();
                  // Log
                  await AccountingChangeLog.create({
                    commercialInvoice: source._id,
                    ciNumber: source.ciNumber,
                    field: `deduction:${origName}`,
                    previousValue: 'charged by another CI',
                    newValue: 'reverted (un-charged) due to removal from target CI',
                    changedBy: req.user._id,
                    changedByRole: req.user.role,
                    changedAt: new Date()
                  });
                }
              }
            } catch (_) { /* noop */ }
          }
          // Log deletion on current CI
          deductionChangeLogs.push({
            field: `deduction:REMOVE`,
            previousValue: `${existingObj.deductionName} (${existingObj.percentage ?? '—'}%)`,
            newValue: '—'
          });
          changedAny = true;
          // Skip pushing this one (deleted)
          continue;
        }
        // Charged toggle
        if (updated && typeof updated.charged === 'boolean' && existingObj.charged !== updated.charged) {
          changedAny = true;
          deductionChangeLogs.push({
            field: `deduction:${existingObj.deductionName}`,
            previousValue: existingObj.charged ? 'charged' : 'not charged',
            newValue: updated.charged ? 'charged' : 'not charged'
          });
          nextObj.charged = updated.charged;
        }
        // For imported deductions, always persist source CI amountDeducted
        {
          const nameStr = String(existingObj.deductionName || '');
          const mm = nameStr.match(/^CI#-(\d+),PO#-(.+)$/);
          if (mm && mm.length >= 3) {
            const srcCiNum = parseInt(mm[1], 10);
            const tail = mm[2];
            try {
              const source = await CommercialInvoice.findOne({ ciNumber: srcCiNum });
              if (source) {
                const poPrefix = `${source.poNumber}-`;
                if (String(tail).startsWith(poPrefix)) {
                  const origName = tail.substring(poPrefix.length);
                  const match = (source.deductions || []).map(d => (typeof d.toObject === 'function' ? d.toObject() : d))
                    .find(so => String(so.deductionName) === String(origName) && (existingObj.percentage === undefined || Number(so.percentage) === Number(existingObj.percentage)));
                  if (match && match.amountDeducted !== existingObj.amountDeducted) {
                    deductionChangeLogs.push({
                      field: `deduction:${existingObj.deductionName}:amountDeducted`,
                      previousValue: (existingObj.amountDeducted / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' }),
                      newValue: (match.amountDeducted / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' })
                    });
                    nextObj.amountDeducted = match.amountDeducted;
                    changedAny = true;
                  }
                }
              }
            } catch (_) { /* noop */ }
          }
        }
        // Percentage change (only if provided, valid, and accounting not CLOSED)
        if (
          updated &&
          updated.percentage !== undefined &&
          updated.percentage !== null &&
          String(ci.accountingStatus).toUpperCase() !== 'CLOSED'
        ) {
          const newPct = Number(updated.percentage);
          if (!isNaN(newPct) && newPct > 0 && newPct <= 100 && newPct !== existingObj.percentage) {
            changedAny = true;
            // Log percentage change
            deductionChangeLogs.push({
              field: `deduction:${existingObj.deductionName}:percentage`,
              previousValue: `${existingObj.percentage}%`,
              newValue: `${newPct}%`,
              reason: updated.reason && String(updated.reason).trim() ? String(updated.reason).trim() : undefined
            });
            nextObj.percentage = newPct;
            // Recompute amountDeducted from accountingPoAmount
            const recomputed = Math.round((ci.accountingPoAmount * newPct) / 100);
            if (recomputed !== existingObj.amountDeducted) {
              deductionChangeLogs.push({
                field: `deduction:${existingObj.deductionName}:amountDeducted`,
                previousValue: (existingObj.amountDeducted / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' }),
                newValue: (recomputed / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' }),
                reason: updated.reason && String(updated.reason).trim() ? String(updated.reason).trim() : undefined
              });
            }
            nextObj.amountDeducted = recomputed;
          }
        }
        newDeductions.push(nextObj);
      }
      ci.deductions = newDeductions;

      if (changedAny && typeof ci.markModified === 'function') {
        ci.markModified('deductions');
      }

      // Add new deductions present in incoming but missing from existing
      if (String(ci.accountingStatus).toUpperCase() !== 'CLOSED') {
        for (const [key, incoming] of incomingMap.entries()) {
          if (existingKeys.has(key)) continue;
          // Accept additions. Support imported entries preferring source-provided amount; custom amount entries; or percentage-based entries as fallback.
          const name = incoming.deductionName && String(incoming.deductionName).trim();
          if (!name) continue;
          // Enforce additions are always charged on creation (imported or custom)
          const charged = true;
          let added;
          const isImportedAdd = /^CI#-\d+,PO#-/.test(name);
          if (isImportedAdd) {
            const full = String(name);
            const m = full.match(/^CI#-(\d+),PO#-(.+)$/);
            let amountCents = null;
            if (incoming.amount !== undefined && !isNaN(Number(incoming.amount))) {
              amountCents = Math.round(Number(incoming.amount) * 100);
            } else if (m && m.length >= 3) {
              const srcCiNum = parseInt(m[1], 10);
              const tail = m[2]; // `${poNumber}-${deductionName}`
              try {
                const source = await CommercialInvoice.findOne({ ciNumber: srcCiNum });
                if (source) {
                  const poPrefix = `${source.poNumber}-`;
                  if (String(tail).startsWith(poPrefix)) {
                    const origName = tail.substring(poPrefix.length);
                    const match = (source.deductions || []).map(d => (typeof d.toObject === 'function' ? d.toObject() : d))
                      .find(so => String(so.deductionName) === String(origName) && (incoming.percentage === undefined || Number(so.percentage) === Number(incoming.percentage)));
                    if (match) amountCents = match.amountDeducted;
                  }
                }
              } catch (_) { /* noop */ }
            }
            const newPct = (incoming.percentage !== undefined && incoming.percentage !== null && !isNaN(Number(incoming.percentage))) ? Number(incoming.percentage) : undefined;
            if (newPct !== undefined && (newPct <= 0 || newPct > 100)) continue;
            if (amountCents === null) {
              // Fallback to destination recompute if we could not resolve amount
              const basePct = newPct ?? 0;
              const recomputed = Math.round((ci.accountingPoAmount * basePct) / 100);
              amountCents = recomputed;
            }
            added = { deductionName: name, charged, amountDeducted: amountCents, ...(newPct !== undefined ? { percentage: newPct } : {}) };
            const pctLabel = newPct !== undefined ? `${newPct}%` : '—%';
            deductionChangeLogs.push({ field: `deduction:ADD`, previousValue: '—', newValue: `${name} (${pctLabel})`, reason: incoming.reason && String(incoming.reason).trim() ? String(incoming.reason).trim() : undefined });
            deductionChangeLogs.push({ field: `deduction:${name}:amountDeducted`, previousValue: '$0.00', newValue: (amountCents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' }), reason: incoming.reason && String(incoming.reason).trim() ? String(incoming.reason).trim() : undefined });
          } else if (incoming.amount !== undefined && !isNaN(Number(incoming.amount))) {
            // Custom or manual amount (display units) -> store in cents; percentage omitted
            const amtCents = Math.round(Number(incoming.amount) * 100);
            if (amtCents <= 0) continue;
            added = { deductionName: name, charged, amountDeducted: amtCents };
            deductionChangeLogs.push({ field: `deduction:ADD`, previousValue: '—', newValue: `${name} (—%)`, reason: incoming.reason && String(incoming.reason).trim() ? String(incoming.reason).trim() : undefined });
            deductionChangeLogs.push({ field: `deduction:${name}:amountDeducted`, previousValue: '$0.00', newValue: (amtCents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' }), reason: incoming.reason && String(incoming.reason).trim() ? String(incoming.reason).trim() : undefined });
          } else if (incoming.percentage !== undefined && incoming.percentage !== null && !isNaN(Number(incoming.percentage))) {
            const newPct = Number(incoming.percentage);
            if (newPct <= 0 || newPct > 100) continue;
            const recomputed = Math.round((ci.accountingPoAmount * newPct) / 100);
            added = { deductionName: name, percentage: newPct, charged, amountDeducted: recomputed };
            deductionChangeLogs.push({ field: `deduction:ADD`, previousValue: '—', newValue: `${name} (${newPct}%)`, reason: incoming.reason && String(incoming.reason).trim() ? String(incoming.reason).trim() : undefined });
            deductionChangeLogs.push({ field: `deduction:${name}:amountDeducted`, previousValue: '$0.00', newValue: (recomputed / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' }), reason: incoming.reason && String(incoming.reason).trim() ? String(incoming.reason).trim() : undefined });
          } else {
            continue;
          }
          ci.deductions.push(added);
          changedAny = true;

          // If this is an imported entry, also mark source CI as charged and set chargedBy*
          const full = String(name);
          const m = full.match(/^CI#-(\d+),PO#-(.+)$/);
          if (m && m.length >= 3) {
            const srcCiNum = parseInt(m[1], 10);
            const tail = m[2]; // `${poNumber}-${deductionName}`
            try {
              const source = await CommercialInvoice.findOne({ ciNumber: srcCiNum });
              if (source) {
                const poPrefix = `${source.poNumber}-`;
                if (String(tail).startsWith(poPrefix)) {
                  const origName = tail.substring(poPrefix.length);
                  let srcChanged = false;
                  source.deductions = (source.deductions || []).map(sd => {
                    const so = typeof sd.toObject === 'function' ? sd.toObject() : sd;
                    if (String(so.deductionName) === String(origName) && (incoming.percentage === undefined || Number(so.percentage) === Number(incoming.percentage))) {
                      const n = { ...so, charged: true, chargedByCiNumber: ci.ciNumber, chargedByPoNumber: ci.poNumber };
                      srcChanged = true;
                      return n;
                    }
                    return so;
                  });
                  if (srcChanged) {
                    source.accountingAmountDue = calculateAccountingAmountDue(source.accountingPoAmount, source.deductions);
                    source.pendingDeductions = calculatePendingDeductions(source.deductions);
                    source.netAmount = calculateNetAmount(source.accountingAmountDue, source.bankCharges);
                    source.varianceAmount = calculateVarianceAmount(source.actualPayment, source.netAmount);
                    source.outstandingBalance = calculateOutstandingBalance(source.netAmount, source.actualPayment);
                    source.accountingStatus = determineAccountingStatus(source, source.deductions);
                    await source.save();
                    await AccountingChangeLog.create({
                      commercialInvoice: source._id,
                      ciNumber: source.ciNumber,
                      field: `deduction:${origName}`,
                      previousValue: 'not charged',
                      newValue: `charged by CI ${ci.ciNumber}/${ci.poNumber}`,
                      changedBy: req.user._id,
                      changedByRole: req.user.role,
                      changedAt: new Date()
                    });
                  }
                }
              }
            } catch (_) { /* noop */ }
          }
        }
        if (changedAny && typeof ci.markModified === 'function') {
          ci.markModified('deductions');
        }
      }
      // Physically remove items flagged with __remove
      const beforeLen = ci.deductions.length;
      ci.deductions = ci.deductions.filter(d => !(d && d.__remove));
      if (ci.deductions.length !== beforeLen && typeof ci.markModified === 'function') {
        ci.markModified('deductions');
      }

      // Persist deduction change logs (toggle and/or percentage/amount changes, and additions)
      if (deductionChangeLogs.length > 0) {
        const logs = deductionChangeLogs.map(l => new AccountingChangeLog({
          commercialInvoice: ci._id,
          ciNumber: ci.ciNumber,
          field: l.field,
          previousValue: l.previousValue,
          newValue: l.newValue,
          reason: l.reason,
          changedBy: req.user._id,
          changedByRole: req.user.role,
          changedAt: new Date()
        }));
        await AccountingChangeLog.insertMany(logs);
      }
    }

    // Update bank charges
    if (bankCharges !== undefined) {
      const charges = Number(bankCharges);
      if (isNaN(charges) || charges < 0) {
        return res.status(400).json({
          success: false,
          message: 'Invalid bank charges'
        });
      }
      if (ci.bankCharges !== charges) {
        const fmt = (c) => `$${(c / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
        await AccountingChangeLog.create({
          commercialInvoice: ci._id,
          ciNumber: ci.ciNumber,
          field: 'bankCharges',
          previousValue: fmt(prev.bankCharges || 0),
          newValue: fmt(charges),
          changedBy: req.user._id,
          changedByRole: req.user.role,
          changedAt: new Date()
        });
        ci.bankCharges = charges;
      }
    }

    // Update actual payment
    if (actualPayment !== undefined) {
      const payment = Number(actualPayment);
      if (isNaN(payment) || payment < 0) {
        return res.status(400).json({
          success: false,
          message: 'Invalid actual payment'
        });
      }
      if (ci.actualPayment !== payment) {
        const fmt = (c) => `$${(c / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
        await AccountingChangeLog.create({
          commercialInvoice: ci._id,
          ciNumber: ci.ciNumber,
          field: 'actualPayment',
          previousValue: fmt(prev.actualPayment || 0),
          newValue: fmt(payment),
          changedBy: req.user._id,
          changedByRole: req.user.role,
          changedAt: new Date()
        });
        ci.actualPayment = payment;
      }
    }

    // Update date received
    if (dateReceived !== undefined) {
      const nextDate = dateReceived ? new Date(dateReceived) : null;
      const prevTime = prev.dateReceived ? new Date(prev.dateReceived).getTime() : null;
      const nextTime = nextDate ? nextDate.getTime() : null;
      if (prevTime !== nextTime) {
        const fmt = (d) => (d ? new Date(d).toLocaleDateString('en-US') : 'N/A');
        await AccountingChangeLog.create({
          commercialInvoice: ci._id,
          ciNumber: ci.ciNumber,
          field: 'dateReceived',
          previousValue: fmt(prev.dateReceived),
          newValue: fmt(nextDate),
          changedBy: req.user._id,
          changedByRole: req.user.role,
          changedAt: new Date()
        });
      }
      ci.dateReceived = nextDate;
    }

    // Update accounting remarks
    if (accountingRemarks !== undefined) {
      const next = accountingRemarks ? accountingRemarks.trim() : '';
      if ((prev.accountingRemarks || '') !== next) {
        await AccountingChangeLog.create({
          commercialInvoice: ci._id,
          ciNumber: ci.ciNumber,
          field: 'accountingRemarks',
          previousValue: (prev.accountingRemarks && prev.accountingRemarks.trim()) ? prev.accountingRemarks : 'N/A',
          newValue: (next && next.trim()) ? next : 'N/A',
          changedBy: req.user._id,
          changedByRole: req.user.role,
          changedAt: new Date()
        });
      }
      ci.accountingRemarks = next;
    }

    // Calculate all amounts
    ci.accountingAmountDue = calculateAccountingAmountDue(ci.accountingPoAmount, ci.deductions);
    ci.pendingDeductions = calculatePendingDeductions(ci.deductions);
    ci.netAmount = calculateNetAmount(ci.accountingAmountDue, ci.bankCharges);
    ci.varianceAmount = calculateVarianceAmount(ci.actualPayment, ci.netAmount);
    ci.outstandingBalance = calculateOutstandingBalance(ci.netAmount, ci.actualPayment);

    // Update or auto-determine accounting status
    if (accountingStatus !== undefined) {
      const validStatuses = ['Ready for Collection', 'Partially Deducted', 'Waiting to Due', 'No Deduction', 'CLOSED'];
      if (!validStatuses.includes(accountingStatus)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid accounting status'
        });
      }
      if (prev.accountingStatus !== accountingStatus) {
        await AccountingChangeLog.create({
          commercialInvoice: ci._id,
          ciNumber: ci.ciNumber,
          field: 'accountingStatus',
          previousValue: (prev.accountingStatus && String(prev.accountingStatus).trim()) ? prev.accountingStatus : 'N/A',
          newValue: (accountingStatus && String(accountingStatus).trim()) ? accountingStatus : 'N/A',
          changedBy: req.user._id,
          changedByRole: req.user.role,
          changedAt: new Date()
        });
      }
      ci.accountingStatus = accountingStatus;
    } else {
      // Auto-determine status
      ci.accountingStatus = determineAccountingStatus(ci, ci.deductions);
    }

    ci.updatedBy = req.user._id;
    await ci.save();

    const populatedCI = await CommercialInvoice.findById(ci._id)
      .populate('buyer', 'buyerName')
      .populate('createdBy', 'firstName lastName email')
      .populate('updatedBy', 'firstName lastName email');

    res.json({
      success: true,
      message: 'Accounting section updated successfully',
      data: {
        ci: populatedCI
      }
    });
  } catch (error) {
    console.error('Update accounting error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update accounting section'
    });
  }
};
