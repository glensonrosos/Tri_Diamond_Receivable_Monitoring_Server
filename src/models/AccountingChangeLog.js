import mongoose from 'mongoose';

const accountingChangeLogSchema = new mongoose.Schema(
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
    field: {
      type: String,
      required: true
    },
    previousValue: {
      type: String,
      required: true
    },
    newValue: {
      type: String,
      required: true
    },
    reason: {
      type: String,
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

accountingChangeLogSchema.index({ commercialInvoice: 1, changedAt: -1 });
accountingChangeLogSchema.index({ ciNumber: 1 });

const AccountingChangeLog = mongoose.model('AccountingChangeLog', accountingChangeLogSchema);

export default AccountingChangeLog;
