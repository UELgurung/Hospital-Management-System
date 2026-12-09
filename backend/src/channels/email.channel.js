'use strict';

const logger = require('../utils/logger');
const env = require('../config/env');
const { renderEmailHtml } = require('../services/notification.templates');

const sent = [];

function remember(entry) {
  sent.push({ ...entry, sentAt: new Date() });
  if (sent.length > 200) sent.shift();
}

/**
 * Email delivery. SMTP is optional: with no host we log the message so
 * local/demo setups still have a working channel, and tests can inspect `outbox`.
 */
async function sendEmail({ to, subject, body, type, html }) {
  const payload = { channel: 'email', to, subject, body, type };
  const htmlBody = html || renderEmailHtml({ title: subject, body, type });

  if (!to) {
    remember({ ...payload, status: 'skipped' });
    return { status: 'skipped' };
  }

  if (!env.SMTP_HOST) {
    remember({ ...payload, status: 'logged' });
    logger.info(`[notify:email] -> ${to}: ${subject}`);
    return { status: 'logged' };
  }

  let nodemailer;
  try {
    // eslint-disable-next-line global-require
    nodemailer = require('nodemailer');
  } catch {
    remember({ ...payload, status: 'logged' });
    logger.warn('[notify:email] nodemailer is not installed — logging instead');
    logger.info(`[notify:email] -> ${to}: ${subject}`);
    return { status: 'logged' };
  }
  const transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
  });

  await transporter.sendMail({
    from: env.SMTP_FROM,
    to,
    subject,
    text: body,
    html: htmlBody,
  });

  remember({ ...payload, status: 'sent' });
  logger.info(`[notify:email:sent] -> ${to}: ${subject}`);
  return { status: 'sent' };
}

module.exports = { sendEmail, outbox: sent };
