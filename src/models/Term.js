import mongoose from 'mongoose';

const termSchema = new mongoose.Schema(
  {
    termLabel: {
      type: String,
      required: [true, 'Term label is required'],
      trim: true
    },
    termDays: {
      type: Number,
      required: [true, 'Term days are required'],
      min: [1, 'Term days must be at least 1'],
      validate: {
        validator: Number.isInteger,
        message: 'Term days must be a whole number'
      }
    },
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
  { timestamps: true }
);

termSchema.index({ termLabel: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });
termSchema.index({ termDays: 1 }, { unique: true });

const Term = mongoose.model('Term', termSchema);

export default Term;
