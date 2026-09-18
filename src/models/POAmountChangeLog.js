import mongoose from 'mongoose';

const poAmountChangeLogSchema = new mongoose.Schema(
  {
    commercialInvoice: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CommercialInvoice',
      required: true
    },
    ciNumber: {
      type: Number,
      required: true
    },
    previousAmount: {
      type: Number,
      required: true
    },
    newAmount: {
      type: Number,
      required: true
    },
    reason: {
      type: String,
      required: [true, 'Reason for change is required'],
      trim: true
    },
    changedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    changedByRole: {
      type: String,
      required: true
    },
    changedAt: {
      type: Date,
      required: true,
      default: Date.now
    }
  },
  {
    timestamps: true
  }
);

poAmountChangeLogSchema.index({ commercialInvoice: 1, changedAt: -1 });
poAmountChangeLogSchema.index({ ciNumber: 1 });

const POAmountChangeLog = mongoose.model('POAmountChangeLog', poAmountChangeLogSchema);

export default POAmountChangeLog;
