'use strict';

const mongoose = require('mongoose');

const NOTIFICATION_TYPES = [
  'APPOINTMENT_BOOKED',
  'APPOINTMENT_CANCELLED',
  'APPOINTMENT_COMPLETED',
  'APPOINTMENT_REMINDER',
  'INVOICE_GENERATED',
  'INVOICE_PAYMENT',
  'INVOICE_VOIDED',
  'QUEUE_TOKEN_ISSUED',
  'QUEUE_TOKEN_CALLED',
];

const CHANNELS = ['in_app', 'email'];
const EMAIL_STATUS = ['pending', 'sent', 'logged', 'skipped', 'failed'];
const SOURCE_KINDS = ['appointment', 'invoice', 'queue'];
const PRIORITIES = ['low', 'normal', 'high'];

const notificationSchema = new mongoose.Schema(
  {
    recipientUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    recipientRole: { type: String, enum: ['admin', 'doctor', 'patient'], required: true, index: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true, index: true },
    priority: { type: String, enum: PRIORITIES, default: 'normal', index: true },
    title: { type: String, required: true, trim: true, maxlength: 180 },
    body: { type: String, required: true, trim: true, maxlength: 2000 },
    channels: {
      type: [{ type: String, enum: CHANNELS }],
      default: () => ['in_app', 'email'],
    },
    email: {
      to: { type: String, trim: true, lowercase: true },
      status: { type: String, enum: EMAIL_STATUS, default: 'pending' },
      error: { type: String, trim: true, maxlength: 500 },
      sentAt: { type: Date },
    },
    sourceKind: { type: String, enum: SOURCE_KINDS },
    sourceId: { type: mongoose.Schema.Types.ObjectId, index: true },
    link: { type: String, trim: true, maxlength: 200 },
    /** Dedupes retries: type + source + recipient. */
    eventKey: { type: String, required: true },
    readAt: { type: Date, default: null, index: true },
    metadata: { type: mongoose.Schema.Types.Mixed, default: undefined },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

notificationSchema.index({ recipientUserId: 1, createdAt: -1 });
notificationSchema.index({ recipientUserId: 1, readAt: 1, createdAt: -1 });
notificationSchema.index({ eventKey: 1 }, { unique: true });

notificationSchema.virtual('unread').get(function unread() {
  return !this.readAt;
});

module.exports = mongoose.model('Notification', notificationSchema);
module.exports.NOTIFICATION_TYPES = NOTIFICATION_TYPES;
module.exports.CHANNELS = CHANNELS;
module.exports.EMAIL_STATUS = EMAIL_STATUS;
module.exports.PRIORITIES = PRIORITIES;
