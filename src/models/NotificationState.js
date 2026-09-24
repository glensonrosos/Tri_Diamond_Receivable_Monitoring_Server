import mongoose from 'mongoose';

const notificationStateSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    lastNotifiedAt: { type: Date },
    lastReadyCount: { type: Number, default: 0 },
    lastReadyCis: { type: [String], default: undefined },
    lastScheduledDay: { type: String }
  },
  { timestamps: true }
);

notificationStateSchema.index({ key: 1 }, { unique: true });

const NotificationState = mongoose.model('NotificationState', notificationStateSchema);
export default NotificationState;
