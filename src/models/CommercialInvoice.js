import mongoose from 'mongoose';

const commercialInvoiceSchema = new mongoose.Schema(
  {
    ciNumber: {
      type: Number,
      required: true,
      unique: true
    },
    buyer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Buyer',
      required: [true, 'Buyer is required']
    },
    poNumber: {
      type: String,
      required: [true, 'PO Number is required'],
      trim: true
    },
    
    // Logistics Section
    shipDate: {
      type: Date
    },
    ciDate: {
      type: Date
    },
    uploadDate: {
      type: Date
    },
    terms: {
      type: Number,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: 'Terms must be a whole number of days'
      }
    },
    dueDate: {
      type: Date
    },
    poAmount: {
      type: Number,
      default: 0
    },
    logisticsDeduction: {
      type: Number,
      default: 0
    },
    logisticsAmountDue: {
      type: Number,
      default: 0
    },
    logisticsRemarks: {
      type: String,
      trim: true
    },
    logisticsStatus: {
      type: String,
      enum: ['OPEN', 'ON-HOLD', 'CANCEL', 'DONE'],
      default: 'OPEN'
    },
    
    // Accounting Section
    accountingPoAmount: {
      type: Number,
      default: 0
    },
    deductions: [{
      deductionId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Deduction'
      },
      deductionName: {
        type: String,
        required: true
      },
      percentage: {
        type: Number,
        // Optional: some custom deductions are amount-only
      },
      amountDeducted: {
        type: Number,
        required: true
      },
      charged: {
        type: Boolean,
        default: false
      },
      // When another CI charges this deduction (source CI view)
      chargedByCiNumber: {
        type: Number
      },
      chargedByPoNumber: {
        type: String,
        trim: true
      }
    }],
    accountingAmountDue: {
      type: Number,
      default: 0
    },
    bankCharges: {
      type: Number,
      default: 0
    },
    netAmount: {
      type: Number,
      default: 0
    },
    actualPayment: {
      type: Number,
      default: 0
    },
    dateReceived: {
      type: Date
    },
    varianceAmount: {
      type: Number,
      default: 0
    },
    outstandingBalance: {
      type: Number,
      default: 0
    },
    pendingDeductions: {
      type: Number,
      default: 0
    },
    accountingRemarks: {
      type: String,
      trim: true
    },
    accountingStatus: {
      type: String,
      enum: ['Ready for Collection', 'Partially Deducted', 'Waiting to Due', 'No Deduction', 'CLOSED'],
      default: 'Waiting to Due'
    },
    
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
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

commercialInvoiceSchema.index({ buyer: 1 });
commercialInvoiceSchema.index({ createdAt: -1 });
// Performance indexes for dashboard filtering/sorting/searching
commercialInvoiceSchema.index({ poNumber: 1 });
commercialInvoiceSchema.index({ logisticsStatus: 1 });
commercialInvoiceSchema.index({ accountingStatus: 1 });
commercialInvoiceSchema.index({ buyer: 1, logisticsStatus: 1, accountingStatus: 1 });

const CommercialInvoice = mongoose.model('CommercialInvoice', commercialInvoiceSchema);

export default CommercialInvoice;
