'use strict';

require('./setupEnv');
const test = require('node:test');
const assert = require('node:assert/strict');

const {
  TYPES,
  buildAudienceMessages,
  inboxLink,
  eventKey,
  priorityFor,
  resolveDelivery,
  renderEmailHtml,
} = require('../src/services/notification.templates');
const { reminderWindow } = require('../src/services/notification.reminders');
const emailChannel = require('../src/channels/email.channel');
const rbac = require('../src/services/rbac.service');
const { RESOURCES, ACTIONS } = rbac;

const ctx = {
  patientName: 'John Doe',
  doctorName: 'Alice Reed',
  dateTime: new Date('2026-12-10T09:30:00.000Z'),
  invoiceNumber: 'INV-20261210-0001',
  totalAmount: 945,
  amountPaid: 500,
  status: 'partially_paid',
  reason: 'Patient rescheduled',
};

test('booking notifies patient, doctor, and staff', () => {
  const messages = buildAudienceMessages(TYPES.APPOINTMENT_BOOKED, ctx);
  assert.deepEqual(messages.map((m) => m.role), ['patient', 'doctor', 'admin']);
  assert.match(messages[0].body, /Dr\. Alice Reed/);
  assert.match(messages[1].body, /John Doe/);
});

test('invoice payment notifies patient and staff only', () => {
  const messages = buildAudienceMessages(TYPES.INVOICE_PAYMENT, ctx);
  assert.deepEqual(messages.map((m) => m.role), ['patient', 'admin']);
  assert.match(messages[0].body, /₹500.00/);
});

test('reminder skips hospital-wide staff fan-out', () => {
  const roles = buildAudienceMessages(TYPES.APPOINTMENT_REMINDER, ctx).map((m) => m.role);
  assert.deepEqual(roles, ['patient', 'doctor']);
});

test('inbox links land on the right role surface', () => {
  assert.equal(inboxLink('patient', 'invoice'), '/patient/invoices');
  assert.equal(inboxLink('admin', 'invoice'), '/admin/billing');
  assert.equal(inboxLink('doctor', 'appointment'), '/doctor');
});

test('eventKey is unique per type, source, and recipient', () => {
  assert.equal(
    eventKey(TYPES.APPOINTMENT_BOOKED, 'appt1', 'user1'),
    'APPOINTMENT_BOOKED:appt1:user1'
  );
});

test('reminder window is centred on the configured lead time', () => {
  const now = new Date('2026-12-06T00:00:00.000Z');
  const { from, to } = reminderWindow(now, 24);
  assert.equal(from.toISOString(), '2026-12-06T23:00:00.000Z');
  assert.equal(to.toISOString(), '2026-12-07T01:00:00.000Z');
});

test('email channel logs when SMTP is not configured', async () => {
  const before = emailChannel.outbox.length;
  const result = await emailChannel.sendEmail({
    to: 'patient@hospital.test',
    subject: 'Appointment confirmed',
    body: 'Your visit is booked.',
    type: TYPES.APPOINTMENT_BOOKED,
  });
  assert.equal(result.status, 'logged');
  assert.equal(emailChannel.outbox.length, before + 1);
  assert.equal(emailChannel.outbox[emailChannel.outbox.length - 1].to, 'patient@hospital.test');
});

test('email channel skips a missing recipient address', async () => {
  const result = await emailChannel.sendEmail({
    to: '',
    subject: 'x',
    body: 'y',
    type: TYPES.INVOICE_GENERATED,
  });
  assert.equal(result.status, 'skipped');
});

test('cancellations are high priority and reminders are low', () => {
  assert.equal(priorityFor(TYPES.APPOINTMENT_CANCELLED), 'high');
  assert.equal(priorityFor(TYPES.INVOICE_VOIDED), 'high');
  assert.equal(priorityFor(TYPES.APPOINTMENT_REMINDER), 'low');
  assert.equal(priorityFor(TYPES.APPOINTMENT_BOOKED), 'normal');
});

test('email opt-out still keeps the in-app row', () => {
  const delivery = resolveDelivery({
    type: TYPES.APPOINTMENT_BOOKED,
    prefs: { email: false, reminders: true },
    email: 'patient@hospital.test',
  });
  assert.equal(delivery.persist, true);
  assert.equal(delivery.sendEmail, false);
  assert.equal(delivery.emailStatus, 'skipped');
});

test('reminder opt-out skips the inbox entirely', () => {
  const delivery = resolveDelivery({
    type: TYPES.APPOINTMENT_REMINDER,
    prefs: { email: true, reminders: false },
    email: 'patient@hospital.test',
  });
  assert.equal(delivery.persist, false);
});

test('email HTML is escaped and branded', () => {
  const html = renderEmailHtml({
    title: 'Visit <complete>',
    body: 'Hi & bye',
    type: TYPES.APPOINTMENT_COMPLETED,
  });
  assert.match(html, /Meridian Hospital/);
  assert.match(html, /Visit &lt;complete&gt;/);
  assert.match(html, /Hi &amp; bye/);
});

test('every role can read and mark their own notifications', () => {
  for (const role of ['admin', 'doctor', 'patient']) {
    assert.equal(rbac.can(role, RESOURCES.NOTIFICATION, ACTIONS.READ), true);
    assert.equal(rbac.can(role, RESOURCES.NOTIFICATION, ACTIONS.UPDATE), true);
  }
  const note = { recipientUserId: 'u3' };
  const patient = { id: 'u3', role: 'patient', patientId: 'p1' };
  const other = { id: 'u9', role: 'patient', patientId: 'p9' };
  assert.equal(rbac.ownsResource(patient, RESOURCES.NOTIFICATION, note), true);
  assert.equal(rbac.ownsResource(other, RESOURCES.NOTIFICATION, note), false);
  assert.deepEqual(rbac.ownershipFilter(patient, RESOURCES.NOTIFICATION), { recipientUserId: 'u3' });
});
