import EmailNotificationLog from '../models/EmailNotificationLog.js';
import NotificationState from '../models/NotificationState.js';
import CommercialInvoice from '../models/CommercialInvoice.js';
import User from '../models/User.js';
import { sendMail } from '../services/mailer.js';
import config from '../config/env.js';

const STATE_KEY = 'ready_collection';

const getLocalDateTime = (date) => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: config.timezone || 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(date).reduce((values, part) => ({ ...values, [part.type]: part.value }), {});
  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`
  };
};

const isSameLocalDay = (a, b) => getLocalDateTime(a).day === getLocalDateTime(b).day;
let autoNotificationInProgress = false;

export const autoNotifyReady = async () => {
  if (autoNotificationInProgress) return;
  autoNotificationInProgress = true;

  try {
    const now = new Date();
    const localNow = getLocalDateTime(now);
    if (localNow.time < config.readyNotificationTime) return;

    const state = (await NotificationState.findOne({ key: STATE_KEY })) || new NotificationState({ key: STATE_KEY });
    if (state.lastScheduledDay === localNow.day) return;

    const readyCis = await CommercialInvoice.find({ accountingStatus: 'Ready for Collection' }).select('_id ciNumber');
    const readyCount = readyCis.length;
    const readyCisIds = readyCis.map(ci => String(ci._id));
    const previousCount = Number(state.lastReadyCount || 0);
    const previousIds = Array.isArray(state.lastReadyCis) ? state.lastReadyCis : null;
    const newlyReadyCis = previousIds
      ? readyCis.filter(ci => !previousIds.includes(String(ci._id)))
      : (previousCount === 0 ? readyCis : []);
    const hasNewReadyCis = newlyReadyCis.length > 0 || readyCount > previousCount;
    let updateReadySnapshot = true;

    if (readyCount > 0 && hasNewReadyCis) {
      const recipients = await User.find({ emailNotificationsEnabled: true, isActive: true }).select('email');
      const toList = recipients.map(r => r.email);

      if (toList.length > 0) {
        const link = config.dashboardUrl || `${config.clientUrl}/dashboard`;
        const addedCis = newlyReadyCis.map(ci => `CI #${ci.ciNumber}`).join(', ');
        const subject = `Ready for Collection CIs: ${readyCount} pending`;
        const html = `
          <p>Hello,</p>
          <p>There are currently <strong>${readyCount}</strong> Commercial Invoice(s) marked as <em>Ready for Collection</em>.</p>
          ${addedCis ? `<p>Newly Ready for Collection: <strong>${addedCis}</strong></p>` : ''}
          <p><a href="${link}">Open Dashboard</a>.</p>
          <p>— Account Receivable Monitoring</p>
        `;

        let status = 'success';
        let errorDetails = '';
        let messageIds = [];
        try {
          const info = await sendMail({ to: toList, subject, html, text: `Ready for Collection: ${readyCount}. ${addedCis ? `Newly ready: ${addedCis}. ` : ''}${link}` });
          if (info?.messageId) messageIds.push(info.messageId);
        } catch (err) {
          status = 'error';
          errorDetails = err?.message || String(err);
        }

        await EmailNotificationLog.create({
          triggeredBy: null,
          recipients: toList,
          readyCount,
          status,
          errorDetails,
          messageIds
        });
        state.lastNotifiedAt = now;
      } else {
        updateReadySnapshot = false;
      }
    }

    if (updateReadySnapshot) {
      state.lastReadyCount = readyCount;
      state.lastReadyCis = readyCisIds;
    }
    state.lastScheduledDay = localNow.day;
    await state.save();
  } catch (err) {
    console.error('autoNotifyReady error:', err);
  } finally {
    autoNotificationInProgress = false;
  }
};

export const getReadyCount = async () => {
  const count = await CommercialInvoice.countDocuments({ accountingStatus: 'Ready for Collection' });
  return count;
};

export const notifyReady = async (req, res) => {
  try {
    const force = Boolean(req.body?.force);
    const readyCis = await CommercialInvoice.find({ accountingStatus: 'Ready for Collection' }).select('_id');
    const readyCount = readyCis.length;

    const state = (await NotificationState.findOne({ key: STATE_KEY })) || new NotificationState({ key: STATE_KEY });

    const now = new Date();
    const canSend = force || (
      readyCount > 0 &&
      ((state.lastReadyCount || 0) === 0) &&
      (!state.lastNotifiedAt || !isSameLocalDay(state.lastNotifiedAt, now))
    );

    if (!canSend) {
      return res.status(200).json({ success: true, message: 'No notification sent (throttled or no transition).', data: { readyCount, lastNotifiedAt: state.lastNotifiedAt } });
    }

    const recipients = await User.find({ emailNotificationsEnabled: true, isActive: true }).select('email');
    const toList = recipients.map(r => r.email);

    if (toList.length === 0) {
      return res.status(200).json({ success: true, message: 'No opted-in recipients. Skipping send.', data: { readyCount } });
    }

    const link = config.dashboardUrl || `${config.clientUrl}/dashboard`;
    const subject = `Ready for Collection CIs: ${readyCount} pending`;
    const html = `
      <p>Hello,</p>
      <p>There are currently <strong>${readyCount}</strong> Commercial Invoice(s) marked as <em>Ready for Collection</em>.</p>
      <p><a href="${link}">Open Dashboard</a> (auto-filter to Ready for Collection if available).</p>
      <p>— Account Receivable Monitoring</p>
    `;

    let status = 'success';
    let errorDetails = '';
    let messageIds = [];

    try {
      const info = await sendMail({ to: toList, subject, html, text: `Ready for Collection: ${readyCount}. Open: ${link}` });
      if (info?.messageId) messageIds.push(info.messageId);
    } catch (err) {
      status = 'error';
      errorDetails = err?.message || String(err);
    }

    const log = await EmailNotificationLog.create({
      triggeredBy: req.user?._id || null,
      recipients: toList,
      readyCount,
      status,
      errorDetails,
      messageIds
    });

    // Update state regardless to avoid spamming on errors
    state.lastNotifiedAt = now;
    state.lastReadyCount = readyCount;
    state.lastReadyCis = readyCis.map(ci => String(ci._id));
    await state.save();

    return res.json({ success: true, message: 'Notification processed', data: { readyCount, log } });
  } catch (error) {
    console.error('notifyReady error:', error);
    return res.status(500).json({ success: false, message: 'Failed to send notification' });
  }
};

export const testEmail = async (req, res) => {
  try {
    const readyCount = await getReadyCount();
    const subject = `TEST: Ready for Collection CIs: ${readyCount} pending`;
    const link = config.dashboardUrl || `${config.clientUrl}/dashboard`;
    const html = `
      <p>Hello ${req.user?.firstName || ''},</p>
      <p>This is a test email from Account Receivable Monitoring.</p>
      <p>Current Ready for Collection count: <strong>${readyCount}</strong></p>
      <p><a href="${link}">Open Dashboard</a></p>
    `;

    const info = await sendMail({ to: req.user.email, subject, html, text: `TEST. Ready: ${readyCount}. ${link}` });

    await EmailNotificationLog.create({
      triggeredBy: req.user?._id || null,
      recipients: [req.user.email],
      readyCount,
      status: 'success',
      errorDetails: '',
      messageIds: info?.messageId ? [info.messageId] : []
    });

    return res.json({ success: true, message: 'Test email sent' });
  } catch (error) {
    console.error('testEmail error:', error);
    return res.status(500).json({ success: false, message: 'Failed to send test email' });
  }
};

export const listLogs = async (req, res) => {
  try {
    const limit = Math.min(Number(req.query.limit || 50), 200);
    const logs = await EmailNotificationLog.find({}).sort({ timestamp: -1 }).limit(limit);
    return res.json({ success: true, data: { logs } });
  } catch (error) {
    console.error('listLogs error:', error);
    return res.status(500).json({ success: false, message: 'Failed to list logs' });
  }
};

export const clearLogs = async (req, res) => {
  try {
    const result = await EmailNotificationLog.deleteMany({});
    return res.json({ success: true, message: 'Logs cleared', data: { deleted: result?.deletedCount || 0 } });
  } catch (error) {
    console.error('clearLogs error:', error);
    return res.status(500).json({ success: false, message: 'Failed to clear logs' });
  }
};
