import CommercialInvoice from '../models/CommercialInvoice.js';
import Buyer from '../models/Buyer.js';
import Deduction from '../models/Deduction.js';
import POAmountChangeLog from '../models/POAmountChangeLog.js';
import Term from '../models/Term.js';

const calculateDueDate = (uploadDate, terms) => {
  if (!uploadDate || !terms) return null;
  const dueDate = new Date(uploadDate);
  dueDate.setDate(dueDate.getDate() + terms);
  return dueDate;
};

const calculateLogisticsAmountDue = (poAmount, logisticsDeduction) => {
  return poAmount - logisticsDeduction;
};

export const updateLogistics = async (req, res) => {
  try {
    const {
      buyer,
      poNumber,
      shipDate,
      ciDate,
      uploadDate,
      terms,
      poAmount,
      logisticsDeduction,
      logisticsRemarks,
      logisticsStatus,
      poAmountChangeReason
    } = req.body;

    const ci = await CommercialInvoice.findById(req.params.id).populate('buyer', 'buyerName');

    if (!ci) {
      return res.status(404).json({
        success: false,
        message: 'Commercial Invoice not found'
      });
    }

    // If current CI is in a locked state (DONE or CANCEL), restrict edits based on role
    if (['DONE', 'CANCEL'].includes(ci.logisticsStatus)) {
      const isAdmin = req.user?.role === 'Admin';
      if (!isAdmin) {
        return res.status(403).json({
          success: false,
          message: `This CI is ${ci.logisticsStatus}. Only Admin can change Logistics Status.`
        });
      }
      // Admin: while locked, only allow changing the status first; block other edits until status is changed away
      const attemptingOtherChanges = (
        buyer !== undefined ||
        poNumber !== undefined ||
        shipDate !== undefined ||
        ciDate !== undefined ||
        uploadDate !== undefined ||
        terms !== undefined ||
        poAmount !== undefined ||
        logisticsDeduction !== undefined ||
        logisticsRemarks !== undefined
      );
      if (attemptingOtherChanges && (!logisticsStatus || logisticsStatus === ci.logisticsStatus)) {
        return res.status(400).json({
          success: false,
          message: `This CI is ${ci.logisticsStatus}. Change Logistics Status first to enable editing.`
        });
      }
    }

    if (buyer) {
      const buyerExists = await Buyer.findById(buyer);
      if (!buyerExists) {
        return res.status(404).json({
          success: false,
          message: 'Buyer not found'
        });
      }
      // Log change only if buyer actually changes (handle populated doc or ObjectId)
      const currentBuyerId = ci.buyer ? (ci.buyer._id ? ci.buyer._id.toString() : ci.buyer.toString()) : null;
      const targetBuyerId = buyer ? buyer.toString() : null;
      if (currentBuyerId !== targetBuyerId) {
        const prevBuyerName = ci.buyer?.buyerName || 'N/A';
        const newBuyerName = buyerExists.buyerName;
        const log = new POAmountChangeLog({
          commercialInvoice: ci._id,
          ciNumber: ci.ciNumber,
          // amount unchanged, log context in reason
          previousAmount: ci.poAmount,
          newAmount: ci.poAmount,
          reason: `Buyer changed: ${prevBuyerName} -> ${newBuyerName}`,
          changedBy: req.user._id,
          changedByRole: req.user.role,
          changedAt: new Date()
        });
        await log.save();
      }
      ci.buyer = buyer;
    }

    if (poNumber !== undefined) {
      const trimmed = (poNumber || '').trim();
      if (trimmed !== ci.poNumber) {
        const prev = ci.poNumber || 'N/A';
        const log = new POAmountChangeLog({
          commercialInvoice: ci._id,
          ciNumber: ci.ciNumber,
          previousAmount: ci.poAmount,
          newAmount: ci.poAmount,
          reason: `PO Number changed: ${prev} -> ${trimmed}`,
          changedBy: req.user._id,
          changedByRole: req.user.role,
          changedAt: new Date()
        });
        await log.save();
      }
      ci.poNumber = trimmed;
    }

    if (shipDate !== undefined) {
      const prev = ci.shipDate ? new Date(ci.shipDate) : null;
      const next = shipDate ? new Date(shipDate) : null;
      const changed = (prev && next && prev.getTime() !== next.getTime()) || (!prev && next) || (prev && !next);
      if (changed) {
        const prevStr = prev ? prev.toLocaleDateString('en-US') : 'N/A';
        const nextStr = next ? next.toLocaleDateString('en-US') : 'N/A';
        const log = new POAmountChangeLog({
          commercialInvoice: ci._id,
          ciNumber: ci.ciNumber,
          previousAmount: ci.poAmount,
          newAmount: ci.poAmount,
          reason: `Ship Date changed: ${prevStr} -> ${nextStr}`,
          changedBy: req.user._id,
          changedByRole: req.user.role,
          changedAt: new Date()
        });
        await log.save();
      }
      ci.shipDate = next;
    }

    if (ciDate !== undefined) {
      const prev = ci.ciDate ? new Date(ci.ciDate) : null;
      const next = ciDate ? new Date(ciDate) : null;
      const changed = (prev && next && prev.getTime() !== next.getTime()) || (!prev && next) || (prev && !next);
      if (changed) {
        const prevStr = prev ? prev.toLocaleDateString('en-US') : 'N/A';
        const nextStr = next ? next.toLocaleDateString('en-US') : 'N/A';
        const log = new POAmountChangeLog({
          commercialInvoice: ci._id,
          ciNumber: ci.ciNumber,
          previousAmount: ci.poAmount,
          newAmount: ci.poAmount,
          reason: `CI Date changed: ${prevStr} -> ${nextStr}`,
          changedBy: req.user._id,
          changedByRole: req.user.role,
          changedAt: new Date()
        });
        await log.save();
      }
      ci.ciDate = next;
    }

    if (uploadDate !== undefined) {
      const prev = ci.uploadDate ? new Date(ci.uploadDate) : null;
      const next = uploadDate ? new Date(uploadDate) : null;
      const changed = (prev && next && prev.getTime() !== next.getTime()) || (!prev && next) || (prev && !next);
      if (changed) {
        const prevStr = prev ? prev.toLocaleDateString('en-US') : 'N/A';
        const nextStr = next ? next.toLocaleDateString('en-US') : 'N/A';
        const log = new POAmountChangeLog({
          commercialInvoice: ci._id,
          ciNumber: ci.ciNumber,
          previousAmount: ci.poAmount,
          newAmount: ci.poAmount,
          reason: `Upload Date changed: ${prevStr} -> ${nextStr}`,
          changedBy: req.user._id,
          changedByRole: req.user.role,
          changedAt: new Date()
        });
        await log.save();
      }
      ci.uploadDate = next;
    }

    if (terms !== undefined) {
      if (terms === '' || terms === null) {
        ci.terms = undefined;
      } else {
        const termDays = Number(terms);
        if (!Number.isInteger(termDays) || termDays < 1) {
          return res.status(400).json({ success: false, message: 'Terms must be a positive whole number of days' });
        }
        const configuredTerm = await Term.findOne({ termDays, isActive: true });
        const isCurrentTerm = Number(ci.terms) === termDays;
        if (!configuredTerm && !isCurrentTerm) {
          return res.status(400).json({ success: false, message: 'Please select an active configured term' });
        }
        ci.terms = termDays;
      }
    }

    if (ci.uploadDate && ci.terms) {
      ci.dueDate = calculateDueDate(ci.uploadDate, ci.terms);
    } else if (!ci.uploadDate) {
      ci.dueDate = null;
    }

    if (poAmount !== undefined) {
      const newAmount = Number(poAmount);
      
      if (isNaN(newAmount) || newAmount < 0) {
        return res.status(400).json({
          success: false,
          message: 'Invalid PO Amount'
        });
      }

      if (ci.poAmount !== newAmount && ci.poAmount !== 0) {
        if (!poAmountChangeReason || !poAmountChangeReason.trim()) {
          return res.status(400).json({
            success: false,
            message: 'Reason for PO Amount change is required'
          });
        }

        const fmt = (cents) => (cents / 100).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
        const reasonText = `PO Amount changed: ${fmt(ci.poAmount)} -> ${fmt(newAmount)} - ${poAmountChangeReason.trim()}`;

        const changeLog = new POAmountChangeLog({
          commercialInvoice: ci._id,
          ciNumber: ci.ciNumber,
          previousAmount: ci.poAmount,
          newAmount: newAmount,
          reason: reasonText,
          changedBy: req.user._id,
          changedByRole: req.user.role,
          changedAt: new Date()
        });

        await changeLog.save();
      }

      ci.poAmount = newAmount;
    }

    if (logisticsDeduction !== undefined) {
      const deduction = Number(logisticsDeduction);
      
      if (isNaN(deduction) || deduction < 0) {
        return res.status(400).json({
          success: false,
          message: 'Invalid Logistics Deduction'
        });
      }

      if (ci.logisticsDeduction !== deduction) {
        const fmt = (cents) => `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
        const prevStr = fmt(ci.logisticsDeduction || 0);
        const nextStr = fmt(deduction);
        const log = new POAmountChangeLog({
          commercialInvoice: ci._id,
          ciNumber: ci.ciNumber,
          previousAmount: ci.poAmount,
          newAmount: ci.poAmount,
          reason: `Logistics Deduction changed: ${prevStr} -> ${nextStr}`,
          changedBy: req.user._id,
          changedByRole: req.user.role,
          changedAt: new Date()
        });
        await log.save();
      }

      ci.logisticsDeduction = deduction;
    }

    ci.logisticsAmountDue = calculateLogisticsAmountDue(
      ci.poAmount,
      ci.logisticsDeduction
    );

    // Always keep Accounting PO Amount in sync with Logistics Amount Due
    const accountingPoAmountBefore = ci.accountingPoAmount;
    ci.accountingPoAmount = ci.logisticsAmountDue;
    const accountingPoAmountChanged = accountingPoAmountBefore !== ci.accountingPoAmount;

    // If the Accounting PO amount changed, recompute deduction amounts based on new PO
    if (accountingPoAmountChanged && ci.deductions && ci.deductions.length > 0) {
      // Deduplicate by deductionId to avoid duplicate rows inflating sums
      const seen = new Map();
      for (const raw of ci.deductions) {
        const d = (typeof raw.toObject === 'function') ? raw.toObject() : raw;
        const key = d.deductionId?.toString() || `${d.deductionName}:${d.percentage}`;
        if (!seen.has(key)) {
          seen.set(key, { ...d });
        } else {
          // Merge charged true if any duplicate was charged
          const prev = seen.get(key);
          seen.set(key, { ...prev, charged: prev.charged || d.charged });
        }
      }
      ci.deductions = Array.from(seen.values()).map(src => ({
        ...src,
        amountDeducted: Math.round((ci.accountingPoAmount * src.percentage) / 100)
      }));
      // Inform Mongoose that nested array values changed
      ci.markModified && ci.markModified('deductions');

      // Immediately recalculate accounting totals to reflect new PO and deduction amounts
      const totalChargedDeductionsImmediate = ci.deductions
        .filter(d => d.charged)
        .reduce((sum, d) => sum + d.amountDeducted, 0);
      ci.accountingAmountDue = ci.accountingPoAmount - totalChargedDeductionsImmediate;
      ci.pendingDeductions = ci.deductions
        .filter(d => !d.charged)
        .reduce((sum, d) => sum + d.amountDeducted, 0);
      ci.netAmount = ci.accountingAmountDue - ci.bankCharges;
      ci.varianceAmount = ci.actualPayment - ci.netAmount;
      ci.outstandingBalance = ci.netAmount - ci.actualPayment;
    }

    // If target logistics status is DONE, auto-sync Accounting values
    const targetIsDone = (typeof logisticsStatus !== 'undefined') ? (logisticsStatus === 'DONE') : (ci.logisticsStatus === 'DONE');
    if (targetIsDone) {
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

      // Recalculate accounting amounts
      const totalChargedDeductions = ci.deductions
        .filter(d => d.charged)
        .reduce((sum, d) => sum + d.amountDeducted, 0);
      ci.accountingAmountDue = ci.accountingPoAmount - totalChargedDeductions;
      ci.pendingDeductions = ci.deductions
        .filter(d => !d.charged)
        .reduce((sum, d) => sum + d.amountDeducted, 0);
      ci.netAmount = ci.accountingAmountDue - ci.bankCharges;
      ci.varianceAmount = ci.actualPayment - ci.netAmount;
      ci.outstandingBalance = ci.netAmount - ci.actualPayment;

      // Determine accounting status using the same rules as accountingController
      const hasDeductions = ci.deductions.length > 0;
      const checkedCount = ci.deductions.filter(d => d.charged).length;
      const allChecked = hasDeductions && checkedCount === ci.deductions.length && ci.deductions.length > 0;
      const someChecked = hasDeductions && checkedCount > 0;
      const someUnchecked = hasDeductions && checkedCount < ci.deductions.length;

      if (someChecked && someUnchecked) {
        ci.accountingStatus = 'Partially Deducted';
      } else if (allChecked && ci.actualPayment > 0) {
        ci.accountingStatus = 'CLOSED';
      } else {
        // UTC-normalized date comparison to avoid timezone-related off-by-one
        const today = new Date();
        today.setUTCHours(0, 0, 0, 0);
        if (ci.dueDate) {
          const dueDate = new Date(ci.dueDate);
          dueDate.setUTCHours(0, 0, 0, 0);
          ci.accountingStatus = (today.getTime() >= dueDate.getTime()) ? 'Ready for Collection' : 'Waiting to Due';
        } else {
          ci.accountingStatus = 'Waiting to Due';
        }
      }
    }

    if (logisticsRemarks !== undefined) {
      ci.logisticsRemarks = logisticsRemarks ? logisticsRemarks.trim() : '';
    }

    if (logisticsStatus !== undefined) {
      if (!['OPEN', 'ON-HOLD', 'CANCEL', 'DONE'].includes(logisticsStatus)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid Logistics Status'
        });
      }
      if (ci.logisticsStatus !== logisticsStatus) {
        const prev = ci.logisticsStatus || 'N/A';
        const next = logisticsStatus;
        const log = new POAmountChangeLog({
          commercialInvoice: ci._id,
          ciNumber: ci.ciNumber,
          previousAmount: ci.poAmount,
          newAmount: ci.poAmount,
          reason: `Logistics Status changed: ${prev} -> ${next}`,
          changedBy: req.user._id,
          changedByRole: req.user.role,
          changedAt: new Date()
        });
        await log.save();
      }
      ci.logisticsStatus = logisticsStatus;
    }

    // Business rules enforcement based on status

    // 2) If target status is ON-HOLD or CANCEL, Remarks are required
    if (ci.logisticsStatus === 'ON-HOLD' || ci.logisticsStatus === 'CANCEL') {
      if (!ci.logisticsRemarks || !ci.logisticsRemarks.trim()) {
        return res.status(400).json({
          success: false,
          message: `Remarks are required when status is ${ci.logisticsStatus}`
        });
      }
    }

    // 3) If target status is DONE, ensure required fields are filled (all except Remarks)
    if (ci.logisticsStatus === 'DONE') {
      const missing = [];
      if (!ci.buyer) missing.push('Buyer');
      if (!ci.poNumber || !ci.poNumber.trim()) missing.push('PO Number');
      if (!ci.shipDate) missing.push('Ship Date');
      if (!ci.ciDate) missing.push('CI Date');
      if (!ci.uploadDate) missing.push('Upload Date');
      if (!ci.terms) missing.push('Terms');
      if (missing.length > 0) {
        return res.status(400).json({
          success: false,
          message: `Cannot set status to DONE. Missing: ${missing.join(', ')}`
        });
      }
    }

    ci.updatedBy = req.user._id;

    await ci.save();

    const populatedCI = await CommercialInvoice.findById(ci._id)
      .populate('buyer', 'buyerName')
      .populate('createdBy', 'firstName lastName email')
      .populate('updatedBy', 'firstName lastName email');

    res.json({
      success: true,
      message: 'Logistics section updated successfully',
      data: {
        ci: populatedCI
      }
    });
  } catch (error) {
    console.error('Update logistics error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update logistics section'
    });
  }
};

export const getPOAmountHistory = async (req, res) => {
  try {
    const ci = await CommercialInvoice.findById(req.params.id);

    if (!ci) {
      return res.status(404).json({
        success: false,
        message: 'Commercial Invoice not found'
      });
    }

    const history = await POAmountChangeLog.find({ commercialInvoice: ci._id })
      .populate('changedBy', 'firstName lastName email')
      .sort({ changedAt: -1 });

    res.json({
      success: true,
      data: {
        history,
        currentAmount: ci.poAmount
      }
    });
  } catch (error) {
    console.error('Get PO Amount history error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve PO Amount history'
    });
  }
};
