'use strict';

const Appointment = require('../models/Appointment');
const env = require('../config/env');
const logger = require('../utils/logger');
const notify = require('./notification.service');

const MS_PER_HOUR = 60 * 60 * 1000;

/**
 * Appointments whose start falls in the reminder window and have not been
 * reminded yet. Window is [now + hours - 1h, now + hours + 1h] so a 15-minute
 * poll still catches the 24h mark.
 */
function reminderWindow(now = new Date(), hours = env.APPOINTMENT_REMINDER_HOURS) {
  const target = now.getTime() + hours * MS_PER_HOUR;
  return {
    from: new Date(target - MS_PER_HOUR),
    to: new Date(target + MS_PER_HOUR),
  };
}

async function sendDueReminders({ now = new Date() } = {}) {
  const { from, to } = reminderWindow(now);
  const due = await Appointment.find({
    status: 'booked',
    reminderSentAt: null,
    dateTime: { $gte: from, $lte: to },
  }).select('_id patientId doctorId dateTime');

  let sent = 0;
  for (const appointment of due) {
    await notify.emitAppointment('reminder', appointment);
    appointment.reminderSentAt = now;
    await appointment.save();
    sent += 1;
  }

  if (sent) logger.info(`Appointment reminders sent: ${sent}`);
  return { scanned: due.length, sent, from, to };
}

let timer = null;

function startReminderJob() {
  if (timer || env.isTest) return;
  const intervalMs = env.REMINDER_POLL_MINUTES * 60 * 1000;
  const tick = () => {
    sendDueReminders().catch((err) => logger.warn(`Reminder job failed: ${err.message}`));
  };
  tick();
  timer = setInterval(tick, intervalMs);
  if (typeof timer.unref === 'function') timer.unref();
  logger.info(`Appointment reminder job every ${env.REMINDER_POLL_MINUTES}m (${env.APPOINTMENT_REMINDER_HOURS}h ahead)`);
}

function stopReminderJob() {
  if (timer) clearInterval(timer);
  timer = null;
}

module.exports = { reminderWindow, sendDueReminders, startReminderJob, stopReminderJob };
