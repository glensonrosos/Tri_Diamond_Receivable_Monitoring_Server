import mongoose from 'mongoose';

const buyerSchema = new mongoose.Schema(
  {
    buyerName: {
      type: String,
      required: [true, 'Buyer name is required'],
      unique: true,
      trim: true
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
  {
    timestamps: true
  }
);

const Buyer = mongoose.model('Buyer', buyerSchema);

export default Buyer;
