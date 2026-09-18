import mongoose from 'mongoose';

const emailNotificationLogSchema = new mongoose.Schema(
  {
    triggeredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    recipients: [{ type: String, trim: true }],
    readyCount: { type: Number, required: true },
    status: { type: String, enum: ['success', 'partial', 'error'], required: true },
    errorDetails: { type: String },
    messageIds: [{ type: String }],
  },
  { timestamps: { createdAt: 'timestamp', updatedAt: false } }
);

emailNotificationLogSchema.index({ timestamp: -1 });

const EmailNotificationLog = mongoose.model('EmailNotificationLog', emailNotificationLogSchema);
export default EmailNotificationLog;
