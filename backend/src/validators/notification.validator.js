'use strict';

const { z } = require('zod');
const { paginationQuery } = require('./common.validator');

const listQuery = paginationQuery.extend({
  unread: z.enum(['true', 'false']).optional(),
  type: z.enum([
    'APPOINTMENT_BOOKED',
    'APPOINTMENT_CANCELLED',
    'APPOINTMENT_COMPLETED',
    'APPOINTMENT_REMINDER',
    'INVOICE_GENERATED',
    'INVOICE_PAYMENT',
    'INVOICE_VOIDED',
    'QUEUE_TOKEN_ISSUED',
    'QUEUE_TOKEN_CALLED',
  ]).optional(),
  priority: z.enum(['low', 'normal', 'high']).optional(),
  role: z.enum(['admin', 'doctor', 'patient']).optional(),
});

const prefsBody = z.object({
  email: z.boolean().optional(),
  reminders: z.boolean().optional(),
}).refine((v) => v.email !== undefined || v.reminders !== undefined, {
  message: 'Provide email and/or reminders',
});

module.exports = { listQuery, prefsBody };
