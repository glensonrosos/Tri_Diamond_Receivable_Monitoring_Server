import mongoose from 'mongoose';

const deductionSchema = new mongoose.Schema(
  {
    deductionName: {
      type: String,
      required: [true, 'Deduction name is required'],
      trim: true
    },
    percentage: {
      type: Number,
      required: [true, 'Percentage is required'],
      min: [0.000001, 'Percentage must be greater than 0%'],
      max: [100, 'Percentage cannot exceed 100%']
    },
    buyers: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Buyer'
    }],
    isActive: {
      type: Boolean,
      default: true
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    }
  },
  {
    timestamps: true
  }
);

deductionSchema.index({ buyers: 1 });

const Deduction = mongoose.model('Deduction', deductionSchema);

export default Deduction;
