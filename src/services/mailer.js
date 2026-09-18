import nodemailer from 'nodemailer';
import config from '../config/env.js';

let transporter;

export const getTransporter = () => {
  if (transporter) return transporter;
  transporter = nodemailer.createTransport({
    host: config.email.host,
    port: config.email.port,
    secure: config.email.secure,
    auth: {
      user: config.email.user,
      pass: config.email.pass
    }
  });
  return transporter;
};

export const sendMail = async ({ to, subject, html, text }) => {
  if (!config.email.enabled) {
    return { accepted: [], rejected: to ? (Array.isArray(to) ? to : [to]) : [], messageId: null, skipped: true };
  }

  const tx = getTransporter();
  const info = await tx.sendMail({
    from: config.email.from || config.email.user,
    to,
    subject,
    text,
    html
  });
  return info;
};
