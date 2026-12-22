'use strict';

const Notification = require('../models/Notification');
const User = require('../models/User');
const Patient = require('../models/Patient');
const Doctor = require('../models/Doctor');
const { ApiError } = require('../utils/apiResponse');
const { paginateQuery } = require('../utils/paginate');
const logger = require('../utils/logger');
const rbac = require('./rbac.service');
const emailChannel = require('../channels/email.channel');
const {
  TYPES,
  buildAudienceMessages,
  inboxLink,
  eventKey,
  priorityFor,
  normalizePrefs,
  resolveDelivery,
  renderEmailHtml,
  DEFAULT_PREFS,
} = require('./notification.templates');

const { RESOURCES, ACTIONS } = rbac;

/**
 * Persist in-app rows and fan out to the email channel.
 * Fire-and-forget around email: a failed send never fails the booking/payment.
 */

async function emit({ type, sourceKind, sourceId, context, audiences }) {
  const messages = buildAudienceMessages(type, context);
  const wanted = messages.filter((m) => !audiences || audiences.includes(m.role));
  const created = [];

  for (const message of wanted) {
    const recipients = (context.recipients || []).filter((r) => r.role === message.role && r.userId);
    for (const recipient of recipients) {
      const doc = await persistAndDeliver({
        type,
        sourceKind,
        sourceId,
        context,
        message,
        recipient,
      });
      if (doc) created.push(doc);
    }
  }

  return created;
}

async function persistAndDeliver({ type, sourceKind, sourceId, context, message, recipient }) {
  const delivery = resolveDelivery({
    type,
    prefs: recipient.notificationPrefs,
    email: recipient.email,
  });
  if (!delivery.persist) return null;

  const key = eventKey(type, context.eventSuffix != null ? `${sourceId}:${context.eventSuffix}` : sourceId, recipient.userId);
  const payload = {
    recipientUserId: recipient.userId,
    recipientRole: recipient.role,
    type,
    priority: priorityFor(type),
    title: message.title,
    body: message.body,
    channels: delivery.channels,
    email: { to: recipient.email || undefined, status: delivery.emailStatus },
    sourceKind,
    sourceId,
    link: inboxLink(recipient.role, sourceKind),
    eventKey: key,
    metadata: {
      patientName: context.patientName,
      doctorName: context.doctorName,
      invoiceNumber: context.invoiceNumber,
    },
  };

  let notification;
  try {
    notification = await Notification.create(payload);
  } catch (err) {
    if (err.code === 11000) return null; // already delivered this event to this user
    throw err;
  }

  if (delivery.sendEmail) {
    deliverEmail(notification).catch((err) => {
      logger.warn(`Email channel failed for ${notification._id}: ${err.message}`);
    });
  }

  return notification;
}

async function deliverEmail(notification) {
  try {
    const result = await emailChannel.sendEmail({
      to: notification.email?.to,
      subject: notification.title,
      body: notification.body,
      type: notification.type,
      html: renderEmailHtml({
        title: notification.title,
        body: notification.body,
        type: notification.type,
      }),
    });
    notification.email = {
      ...(notification.email?.toObject ? notification.email.toObject() : notification.email),
      status: result.status,
      sentAt: result.status === 'sent' || result.status === 'logged' ? new Date() : undefined,
      error: undefined,
    };
    await notification.save();
  } catch (err) {
    notification.email = {
      ...(notification.email?.toObject ? notification.email.toObject() : notification.email),
      status: 'failed',
      error: err.message,
    };
    await notification.save().catch(() => {});
    throw err;
  }
}

async function loadAppointmentPeople(appointment) {
  const [patient, doctor, admins] = await Promise.all([
    Patient.findById(appointment.patientId).populate('userId', 'name email isActive notificationPrefs').lean(),
    Doctor.findById(appointment.doctorId).populate('userId', 'name email isActive notificationPrefs').lean(),
    User.find({ role: 'admin', isActive: { $ne: false } }).select('_id name email role notificationPrefs').lean(),
  ]);

  const patientUser = patient?.userId;
  const doctorUser = doctor?.userId;

  const recipients = [];
  if (patientUser?._id) {
    recipients.push({
      role: 'patient',
      userId: patientUser._id,
      email: patientUser.email,
      name: patientUser.name,
      notificationPrefs: patientUser.notificationPrefs,
    });
  }
  if (doctorUser?._id) {
    recipients.push({
      role: 'doctor',
      userId: doctorUser._id,
      email: doctorUser.email,
      name: doctorUser.name,
      notificationPrefs: doctorUser.notificationPrefs,
    });
  }
  for (const admin of admins) {
    recipients.push({
      role: 'admin',
      userId: admin._id,
      email: admin.email,
      name: admin.name,
      notificationPrefs: admin.notificationPrefs,
    });
  }

  return {
    patientName: patientUser?.name || 'patient',
    doctorName: doctorUser?.name || 'doctor',
    recipients,
  };
}

async function loadInvoicePeople(invoice) {
  const patient = await Patient.findById(invoice.patientId).populate('userId', 'name email notificationPrefs').lean();
  let doctorName = 'doctor';
  let doctorRecipients = [];

  if (invoice.appointmentId) {
    const Appointment = require('../models/Appointment');
    const appt = await Appointment.findById(invoice.appointmentId).select('doctorId').lean();
    if (appt?.doctorId) {
      const doctor = await Doctor.findById(appt.doctorId).populate('userId', 'name email notificationPrefs').lean();
      doctorName = doctor?.userId?.name || doctorName;
      if (doctor?.userId?._id) {
        doctorRecipients.push({
          role: 'doctor',
          userId: doctor.userId._id,
          email: doctor.userId.email,
          name: doctor.userId.name,
          notificationPrefs: doctor.userId.notificationPrefs,
        });
      }
    }
  }

  const admins = await User.find({ role: 'admin', isActive: { $ne: false } }).select('_id name email role notificationPrefs').lean();
  const patientUser = patient?.userId;
  const recipients = [];
  if (patientUser?._id) {
    recipients.push({
      role: 'patient',
      userId: patientUser._id,
      email: patientUser.email,
      name: patientUser.name,
      notificationPrefs: patientUser.notificationPrefs,
    });
  }
  recipients.push(...doctorRecipients);
  for (const admin of admins) {
    recipients.push({
      role: 'admin',
      userId: admin._id,
      email: admin.email,
      name: admin.name,
      notificationPrefs: admin.notificationPrefs,
    });
  }

  return {
    patientName: patientUser?.name || 'patient',
    doctorName,
    recipients,
  };
}

async function emitAppointment(event, appointment, extra = {}) {
  try {
    const type = {
      booked: TYPES.APPOINTMENT_BOOKED,
      cancelled: TYPES.APPOINTMENT_CANCELLED,
      completed: TYPES.APPOINTMENT_COMPLETED,
      reminder: TYPES.APPOINTMENT_REMINDER,
    }[event];
    if (!type) return [];

    const people = await loadAppointmentPeople(appointment);
    return emit({
      type,
      sourceKind: 'appointment',
      sourceId: appointment._id,
      context: {
        ...people,
        dateTime: appointment.dateTime,
        reason: extra.reason,
      },
    });
  } catch (err) {
    logger.warn(`Could not send ${event} notification: ${err.message}`);
    return [];
  }
}

/** Queue events only notify the patient, so the appointment people loader is reused. */
async function emitQueue(event, token, extra = {}) {
  try {
    const type = {
      issued: TYPES.QUEUE_TOKEN_ISSUED,
      called: TYPES.QUEUE_TOKEN_CALLED,
    }[event];
    if (!type) return [];

    const people = await loadAppointmentPeople({ patientId: token.patientId, doctorId: token.doctorId });
    return emit({
      type,
      sourceKind: 'queue',
      sourceId: token._id,
      context: {
        ...people,
        tokenLabel: token.tokenLabel,
        room: token.room || extra.room,
        ahead: extra.ahead,
        // A recalled token must notify again, so the dedupe key includes the call count.
        eventSuffix: event === 'called' ? token.callCount : undefined,
      },
      audiences: ['patient'],
    });
  } catch (err) {
    logger.warn(`Queue ${event} notification failed: ${err.message}`);
    return [];
  }
}

async function emitInvoice(event, invoice, extra = {}) {
  try {
    const type = {
      generated: TYPES.INVOICE_GENERATED,
      payment: TYPES.INVOICE_PAYMENT,
      voided: TYPES.INVOICE_VOIDED,
    }[event];
    if (!type) return [];

    const people = await loadInvoicePeople(invoice);
    return emit({
      type,
      sourceKind: 'invoice',
      sourceId: invoice._id,
      context: {
        ...people,
        invoiceNumber: invoice.invoiceNumber,
        totalAmount: invoice.totalAmount,
        amountPaid: extra.amount ?? extra.paymentAmount,
        status: invoice.status,
        reason: extra.reason,
      },
    });
  } catch (err) {
    logger.warn(`Invoice ${event} notification failed: ${err.message}`);
    return [];
  }
}

/* ------------------------------------------------------------------ *
 *  Legacy helpers used by appointment/billing services
 * ------------------------------------------------------------------ */

function appointmentBooked(payload) {
  return emitAppointment('booked', payload, payload);
}
function appointmentCancelled(payload) {
  return emitAppointment('cancelled', payload, payload);
}
function appointmentCompleted(payload) {
  return emitAppointment('completed', payload, payload);
}
function appointmentReminder(payload) {
  return emitAppointment('reminder', payload, payload);
}
function invoiceGenerated(payload) {
  return emitInvoice('generated', payload, payload);
}

/* ------------------------------------------------------------------ *
 *  Inbox API
 * ------------------------------------------------------------------ */

async function listMine(user, query = {}) {
  rbac.assertCan(user, RESOURCES.NOTIFICATION, ACTIONS.READ);
  const filter = { recipientUserId: user.id };
  if (query.unread === 'true' || query.unread === true) filter.readAt = null;
  if (query.type) filter.type = query.type;
  if (query.priority) filter.priority = query.priority;

  return paginateQuery(Notification, filter, {
    query,
    sort: { createdAt: -1 },
  });
}

async function listAll(user, query = {}) {
  rbac.assertCan(user, RESOURCES.NOTIFICATION, ACTIONS.READ);
  if (user.role !== 'admin') throw ApiError.forbidden('Hospital-wide notifications are admin-only');

  const filter = {};
  if (query.unread === 'true' || query.unread === true) filter.readAt = null;
  if (query.type) filter.type = query.type;
  if (query.priority) filter.priority = query.priority;
  if (query.role) filter.recipientRole = query.role;

  return paginateQuery(Notification, filter, {
    query,
    sort: { createdAt: -1 },
    populate: [{ path: 'recipientUserId', select: 'name email role' }],
  });
}

async function unreadCount(user) {
  rbac.assertCan(user, RESOURCES.NOTIFICATION, ACTIONS.READ);
  const count = await Notification.countDocuments({ recipientUserId: user.id, readAt: null });
  return { count };
}

async function markRead(user, id) {
  rbac.assertCan(user, RESOURCES.NOTIFICATION, ACTIONS.UPDATE);
  const notification = await Notification.findById(id);
  if (!notification) throw ApiError.notFound('Notification not found');
  rbac.assertAccess(user, RESOURCES.NOTIFICATION, ACTIONS.UPDATE, notification);
  if (!notification.readAt) {
    notification.readAt = new Date();
    await notification.save();
  }
  return notification;
}

async function markAllRead(user) {
  rbac.assertCan(user, RESOURCES.NOTIFICATION, ACTIONS.UPDATE);
  const result = await Notification.updateMany(
    { recipientUserId: user.id, readAt: null },
    { $set: { readAt: new Date() } }
  );
  return { updated: result.modifiedCount };
}

async function markUnread(user, id) {
  rbac.assertCan(user, RESOURCES.NOTIFICATION, ACTIONS.UPDATE);
  const notification = await Notification.findById(id);
  if (!notification) throw ApiError.notFound('Notification not found');
  rbac.assertAccess(user, RESOURCES.NOTIFICATION, ACTIONS.UPDATE, notification);
  if (notification.readAt) {
    notification.readAt = null;
    await notification.save();
  }
  return notification;
}

async function getPreferences(user) {
  rbac.assertCan(user, RESOURCES.NOTIFICATION, ACTIONS.READ);
  const doc = await User.findById(user.id).select('notificationPrefs').lean();
  return normalizePrefs(doc?.notificationPrefs);
}

async function updatePreferences(user, patch = {}) {
  rbac.assertCan(user, RESOURCES.NOTIFICATION, ACTIONS.UPDATE);
  const current = await User.findById(user.id).select('notificationPrefs').lean();
  const merged = normalizePrefs({ ...DEFAULT_PREFS, ...current?.notificationPrefs, ...patch });
  await User.findByIdAndUpdate(user.id, { $set: { notificationPrefs: merged } });
  return merged;
}

module.exports = {
  emit,
  emitAppointment,
  emitInvoice,
  emitQueue,
  appointmentBooked,
  appointmentCancelled,
  appointmentCompleted,
  appointmentReminder,
  invoiceGenerated,
  listMine,
  listAll,
  unreadCount,
  markRead,
  markAllRead,
  markUnread,
  getPreferences,
  updatePreferences,
  TYPES,
  outbox: emailChannel.outbox,
};
