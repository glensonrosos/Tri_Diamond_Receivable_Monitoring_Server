import Buyer from '../models/Buyer.js';
import Deduction from '../models/Deduction.js';

export const getAllBuyers = async (req, res) => {
  try {
    const buyers = await Buyer.find()
      .sort({ buyerName: 1 });

    res.json({
      success: true,
      data: {
        buyers
      }
    });
  } catch (error) {
    console.error('Get all buyers error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve buyers'
    });
  }
};

export const getBuyerById = async (req, res) => {
  try {
    const buyer = await Buyer.findById(req.params.id);

    if (!buyer) {
      return res.status(404).json({
        success: false,
        message: 'Buyer not found'
      });
    }

    const deductions = await Deduction.find({ buyer: req.params.id });

    res.json({
      success: true,
      data: {
        buyer,
        deductions
      }
    });
  } catch (error) {
    console.error('Get buyer by ID error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve buyer'
    });
  }
};

export const createBuyer = async (req, res) => {
  try {
    const { buyerName } = req.body;

    if (!buyerName || !buyerName.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Buyer name is required'
      });
    }

    const existingBuyer = await Buyer.findOne({ 
      buyerName: { $regex: new RegExp(`^${buyerName.trim()}$`, 'i') }
    });

    if (existingBuyer) {
      return res.status(400).json({
        success: false,
        message: 'Buyer name already exists'
      });
    }

    const buyer = new Buyer({
      buyerName: buyerName.trim(),
      isActive: true,
      createdBy: req.user._id
    });

    await buyer.save();

    res.status(201).json({
      success: true,
      message: 'Buyer created successfully',
      data: {
        buyer
      }
    });
  } catch (error) {
    console.error('Create buyer error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create buyer'
    });
  }
};

export const updateBuyer = async (req, res) => {
  try {
    const { buyerName } = req.body;

    if (!buyerName || !buyerName.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Buyer name is required'
      });
    }

    const buyer = await Buyer.findById(req.params.id);

    if (!buyer) {
      return res.status(404).json({
        success: false,
        message: 'Buyer not found'
      });
    }

    const existingBuyer = await Buyer.findOne({
      buyerName: { $regex: new RegExp(`^${buyerName.trim()}$`, 'i') },
      _id: { $ne: req.params.id }
    });

    if (existingBuyer) {
      return res.status(400).json({
        success: false,
        message: 'Buyer name already exists'
      });
    }

    buyer.buyerName = buyerName.trim();
    buyer.updatedBy = req.user._id;

    await buyer.save();

    res.json({
      success: true,
      message: 'Buyer updated successfully',
      data: {
        buyer
      }
    });
  } catch (error) {
    console.error('Update buyer error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update buyer'
    });
  }
};

export const deleteBuyer = async (req, res) => {
  try {
    const buyer = await Buyer.findById(req.params.id);

    if (!buyer) {
      return res.status(404).json({
        success: false,
        message: 'Buyer not found'
      });
    }

    const deductionCount = await Deduction.countDocuments({ buyers: req.params.id });

    if (deductionCount > 0) {
      return res.status(400).json({
        success: false,
        message: `Cannot delete buyer. ${deductionCount} deduction(s) are associated with this buyer. Please delete the deductions first.`
      });
    }

    await Buyer.findByIdAndDelete(req.params.id);

    res.json({
      success: true,
      message: 'Buyer deleted successfully'
    });
  } catch (error) {
    console.error('Delete buyer error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete buyer'
    });
  }
};

export const toggleBuyerStatus = async (req, res) => {
  try {
    const buyer = await Buyer.findById(req.params.id);

    if (!buyer) {
      return res.status(404).json({
        success: false,
        message: 'Buyer not found'
      });
    }

    buyer.isActive = !buyer.isActive;
    buyer.updatedBy = req.user._id;
    await buyer.save();

    res.json({
      success: true,
      message: `Buyer ${buyer.isActive ? 'activated' : 'deactivated'} successfully`,
      data: {
        buyer
      }
    });
  } catch (error) {
    console.error('Toggle buyer status error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update buyer status'
    });
  }
};
