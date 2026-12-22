'use strict';

const { formatDateTime } = require('../utils/formatDate');

const TYPES = {
  APPOINTMENT_BOOKED: 'APPOINTMENT_BOOKED',
  APPOINTMENT_CANCELLED: 'APPOINTMENT_CANCELLED',
  APPOINTMENT_COMPLETED: 'APPOINTMENT_COMPLETED',
  APPOINTMENT_REMINDER: 'APPOINTMENT_REMINDER',
  INVOICE_GENERATED: 'INVOICE_GENERATED',
  INVOICE_PAYMENT: 'INVOICE_PAYMENT',
  INVOICE_VOIDED: 'INVOICE_VOIDED',
  QUEUE_TOKEN_ISSUED: 'QUEUE_TOKEN_ISSUED',
  QUEUE_TOKEN_CALLED: 'QUEUE_TOKEN_CALLED',
};

function when(dateTime) {
  return formatDateTime(dateTime);
}

function money(amount) {
  const n = Number(amount);
  if (!Number.isFinite(n)) return String(amount ?? '');
  return `₹${n.toFixed(2)}`;
}

/**
 * Role-specific copy for an event. Returns one message per audience that
 * should be notified. Pure so it can be unit-tested without Mongo.
 */
function buildAudienceMessages(type, ctx = {}) {
  const patient = ctx.patientName || 'patient';
  const doctor = ctx.doctorName || 'doctor';
  const slot = ctx.dateTime ? when(ctx.dateTime) : 'the scheduled time';
  const reason = ctx.reason ? ` Reason: ${ctx.reason}` : '';
  const invoice = ctx.invoiceNumber || 'an invoice';
  const total = money(ctx.totalAmount);
  const paid = money(ctx.amountPaid ?? ctx.paymentAmount);
  const status = ctx.status || '';

  const catalog = {
    [TYPES.APPOINTMENT_BOOKED]: [
      {
        role: 'patient',
        title: 'Appointment confirmed',
        body: `Hi ${patient}, your appointment with Dr. ${doctor} on ${slot} is confirmed.`,
      },
      {
        role: 'doctor',
        title: 'New appointment booked',
        body: `${patient} booked a visit with you on ${slot}.`,
      },
      {
        role: 'admin',
        title: 'New appointment',
        body: `${patient} booked with Dr. ${doctor} on ${slot}.`,
      },
    ],
    [TYPES.APPOINTMENT_CANCELLED]: [
      {
        role: 'patient',
        title: 'Appointment cancelled',
        body: `Hi ${patient}, your appointment with Dr. ${doctor} on ${slot} was cancelled.${reason}`,
      },
      {
        role: 'doctor',
        title: 'Appointment cancelled',
        body: `${patient}'s visit on ${slot} was cancelled.${reason}`,
      },
      {
        role: 'admin',
        title: 'Appointment cancelled',
        body: `${patient} / Dr. ${doctor} on ${slot} was cancelled.${reason}`,
      },
    ],
    [TYPES.APPOINTMENT_COMPLETED]: [
      {
        role: 'patient',
        title: 'Visit complete',
        body: `Hi ${patient}, your visit with Dr. ${doctor} on ${slot} is complete. Records and invoice are now available.`,
      },
      {
        role: 'doctor',
        title: 'Visit marked complete',
        body: `You completed the visit with ${patient} on ${slot}.`,
      },
      {
        role: 'admin',
        title: 'Appointment completed',
        body: `Dr. ${doctor} completed the visit with ${patient} on ${slot}.`,
      },
    ],
    [TYPES.APPOINTMENT_REMINDER]: [
      {
        role: 'patient',
        title: 'Appointment reminder',
        body: `Reminder: you have an appointment with Dr. ${doctor} at ${slot}.`,
      },
      {
        role: 'doctor',
        title: 'Upcoming appointment',
        body: `Reminder: ${patient} is scheduled with you at ${slot}.`,
      },
    ],
    [TYPES.INVOICE_GENERATED]: [
      {
        role: 'patient',
        title: `Invoice ${invoice}`,
        body: `Hi ${patient}, invoice ${invoice} for ${total} has been generated.`,
      },
      {
        role: 'doctor',
        title: `Invoice ${invoice} issued`,
        body: `Invoice ${invoice} (${total}) was generated for ${patient}.`,
      },
      {
        role: 'admin',
        title: `Invoice ${invoice} generated`,
        body: `Invoice ${invoice} for ${patient} totals ${total}.`,
      },
    ],
    [TYPES.INVOICE_PAYMENT]: [
      {
        role: 'patient',
        title: `Payment recorded — ${invoice}`,
        body: `A payment of ${paid} was applied to invoice ${invoice}. Status: ${status || 'updated'}.`,
      },
      {
        role: 'admin',
        title: `Payment on ${invoice}`,
        body: `${patient} paid ${paid} toward invoice ${invoice}. Status: ${status || 'updated'}.`,
      },
    ],
    [TYPES.INVOICE_VOIDED]: [
      {
        role: 'patient',
        title: `Invoice ${invoice} voided`,
        body: `Invoice ${invoice} has been voided.${reason}`,
      },
      {
        role: 'admin',
        title: `Invoice ${invoice} voided`,
        body: `Invoice ${invoice} for ${patient} was voided.${reason}`,
      },
    ],
    [TYPES.QUEUE_TOKEN_ISSUED]: [
      {
        role: 'patient',
        title: `Token ${ctx.tokenLabel || ''} issued`,
        body: `Hi ${patient}, your token for Dr. ${doctor} is ${ctx.tokenLabel || ''}. ${ctx.ahead ?? 0} patient(s) ahead of you.`,
      },
    ],
    [TYPES.QUEUE_TOKEN_CALLED]: [
      {
        role: 'patient',
        title: `Token ${ctx.tokenLabel || ''} - it's your turn`,
        body: `Hi ${patient}, please proceed to ${ctx.room || `Dr. ${doctor}'s room`}. Your token ${ctx.tokenLabel || ''} has been called.`,
      },
    ],
  };

  return catalog[type] || [];
}

function inboxLink(role, sourceKind) {
  if (sourceKind === 'queue') {
    if (role === 'patient') return '/patient/queue';
    if (role === 'doctor') return '/doctor/queue';
    return '/admin/queue';
  }
  if (sourceKind === 'invoice') {
    if (role === 'patient') return '/patient/invoices';
    if (role === 'admin') return '/admin/billing';
    return '/doctor';
  }
  if (role === 'patient') return '/patient';
  if (role === 'doctor') return '/doctor';
  return '/admin/appointments';
}

function eventKey(type, sourceId, recipientUserId) {
  return `${type}:${sourceId}:${recipientUserId}`;
}

function priorityFor(type) {
  if (type === TYPES.APPOINTMENT_CANCELLED || type === TYPES.INVOICE_VOIDED) return 'high';
  if (type === TYPES.QUEUE_TOKEN_CALLED) return 'high';
  if (type === TYPES.APPOINTMENT_REMINDER) return 'low';
  return 'normal';
}

const DEFAULT_PREFS = { email: true, reminders: true };

function normalizePrefs(prefs = {}) {
  return {
    email: prefs.email !== false,
    reminders: prefs.reminders !== false,
  };
}

/**
 * Decide whether to persist an inbox row and/or send email.
 * Pure so preference rules can be unit-tested without Mongo.
 */
function resolveDelivery({ type, prefs = {}, email } = {}) {
  const next = normalizePrefs(prefs);
  if (type === TYPES.APPOINTMENT_REMINDER && !next.reminders) {
    return { persist: false, sendEmail: false, emailStatus: 'skipped', channels: ['in_app'] };
  }
  const sendEmail = next.email && Boolean(email);
  return {
    persist: true,
    sendEmail,
    emailStatus: sendEmail ? 'pending' : 'skipped',
    channels: sendEmail ? ['in_app', 'email'] : ['in_app'],
  };
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderEmailHtml({ title, body, type }) {
  return `<!DOCTYPE html>
<html lang="en"><body style="margin:0;padding:24px;background:#eef3f9;font-family:Georgia,serif;color:#1c2b3a">
  <div style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #d7e2f0;border-radius:12px;padding:24px">
    <p style="margin:0 0 8px;color:#0f62b0;font-weight:700">Meridian Hospital</p>
    <h1 style="font-size:20px;margin:0 0 12px">${escapeHtml(title)}</h1>
    <p style="line-height:1.55;margin:0 0 16px">${escapeHtml(body)}</p>
    <p style="font-size:12px;color:#6b7c8f;margin:0">${escapeHtml(type)} · This is an automated message.</p>
  </div>
</body></html>`;
}

module.exports = {
  TYPES,
  DEFAULT_PREFS,
  buildAudienceMessages,
  inboxLink,
  eventKey,
  money,
  priorityFor,
  normalizePrefs,
  resolveDelivery,
  renderEmailHtml,
};
