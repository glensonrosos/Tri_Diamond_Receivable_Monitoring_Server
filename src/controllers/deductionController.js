import Deduction from '../models/Deduction.js';
import Buyer from '../models/Buyer.js';

export const getAllDeductions = async (req, res) => {
  try {
    const deductions = await Deduction.find()
      .populate('buyers', 'buyerName')
      .sort({ createdAt: -1 });

    res.json({
      success: true,
      data: {
        deductions
      }
    });
  } catch (error) {
    console.error('Get all deductions error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve deductions'
    });
  }
};

export const getDeductionsByBuyer = async (req, res) => {
  try {
    const deductions = await Deduction.find({ buyers: req.params.buyerId })
      .populate('buyers', 'buyerName')
      .sort({ deductionName: 1 });

    res.json({
      success: true,
      data: {
        deductions
      }
    });
  } catch (error) {
    console.error('Get deductions by buyer error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve deductions'
    });
  }
};

export const getDeductionById = async (req, res) => {
  try {
    const deduction = await Deduction.findById(req.params.id)
      .populate('buyers', 'buyerName');

    if (!deduction) {
      return res.status(404).json({
        success: false,
        message: 'Deduction not found'
      });
    }

    res.json({
      success: true,
      data: {
        deduction
      }
    });
  } catch (error) {
    console.error('Get deduction by ID error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve deduction'
    });
  }
};

export const createDeduction = async (req, res) => {
  try {
    const { deductionName, percentage, buyers } = req.body;

    if (!deductionName || !deductionName.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Deduction name is required'
      });
    }

    if (percentage === undefined || percentage === null) {
      return res.status(400).json({
        success: false,
        message: 'Percentage is required'
      });
    }

    const pctCreate = Number(percentage);
    if (isNaN(pctCreate) || pctCreate <= 0 || pctCreate > 100) {
      return res.status(400).json({
        success: false,
        message: 'Percentage must be > 0 and ≤ 100'
      });
    }

    // Buyers are optional; validate only if provided
    const buyerIdsCreate = Array.isArray(buyers) ? buyers : [];
    if (buyerIdsCreate.length > 0) {
      const buyerDocs = await Buyer.find({ _id: { $in: buyerIdsCreate } });
      if (buyerDocs.length !== buyerIdsCreate.length) {
        return res.status(404).json({
          success: false,
          message: 'One or more buyers not found'
        });
      }
    }

    const deduction = new Deduction({
      deductionName: deductionName.trim(),
      percentage: Number(percentage),
      buyers: buyerIdsCreate,
      isActive: true,
      createdBy: req.user._id
    });

    await deduction.save();

    const populatedDeduction = await Deduction.findById(deduction._id)
      .populate('buyers', 'buyerName');

    res.status(201).json({
      success: true,
      message: 'Deduction created successfully',
      data: {
        deduction: populatedDeduction
      }
    });
  } catch (error) {
    console.error('Create deduction error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create deduction'
    });
  }
};

export const updateDeduction = async (req, res) => {
  try {
    const { deductionName, percentage, buyers } = req.body;

    if (!deductionName || !deductionName.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Deduction name is required'
      });
    }

    if (percentage === undefined || percentage === null) {
      return res.status(400).json({
        success: false,
        message: 'Percentage is required'
      });
    }

    const pctUpdate = Number(percentage);
    if (isNaN(pctUpdate) || pctUpdate <= 0 || pctUpdate > 100) {
      return res.status(400).json({
        success: false,
        message: 'Percentage must be > 0 and ≤ 100'
      });
    }

    const deduction = await Deduction.findById(req.params.id);

    if (!deduction) {
      return res.status(404).json({
        success: false,
        message: 'Deduction not found'
      });
    }

    // Buyers are optional; when provided, validate existence
    const buyerIds = Array.isArray(buyers) ? buyers : [];
    if (buyerIds.length > 0) {
      const buyerDocs = await Buyer.find({ _id: { $in: buyerIds } });
      if (buyerDocs.length !== buyerIds.length) {
        return res.status(404).json({
          success: false,
          message: 'One or more buyers not found'
        });
      }
    }

    deduction.deductionName = deductionName.trim();
    deduction.percentage = Number(percentage);
    deduction.buyers = buyerIds;
    deduction.updatedBy = req.user._id;

    await deduction.save();

    const populatedDeduction = await Deduction.findById(deduction._id)
      .populate('buyers', 'buyerName');

    res.json({
      success: true,
      message: 'Deduction updated successfully',
      data: {
        deduction: populatedDeduction
      }
    });
  } catch (error) {
    console.error('Update deduction error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update deduction'
    });
  }
};

export const deleteDeduction = async (req, res) => {
  try {
    const deduction = await Deduction.findById(req.params.id);

    if (!deduction) {
      return res.status(404).json({
        success: false,
        message: 'Deduction not found'
      });
    }

    await Deduction.findByIdAndDelete(req.params.id);

    res.json({
      success: true,
      message: 'Deduction deleted successfully'
    });
  } catch (error) {
    console.error('Delete deduction error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete deduction'
    });
  }
};

export const toggleDeductionStatus = async (req, res) => {
  try {
    const deduction = await Deduction.findById(req.params.id);

    if (!deduction) {
      return res.status(404).json({
        success: false,
        message: 'Deduction not found'
      });
    }

    deduction.isActive = !deduction.isActive;
    deduction.updatedBy = req.user._id;
    await deduction.save();

    const populatedDeduction = await Deduction.findById(deduction._id)
      .populate('buyers', 'buyerName');

    res.json({
      success: true,
      message: `Deduction ${deduction.isActive ? 'activated' : 'deactivated'} successfully`,
      data: {
        deduction: populatedDeduction
      }
    });
  } catch (error) {
    console.error('Toggle deduction status error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update deduction status'
    });
  }
};
