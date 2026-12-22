'use strict';

const { z } = require('zod');
const { objectId, dateKey } = require('./common.validator');
const { ATTENDANCE_STATUSES } = require('../models/Attendance');

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must be HH:mm');

const dailyQuery = z.object({
  date: dateKey.optional(),
  staffRole: z.string().max(40).optional(),
  departmentId: objectId.optional(),
  search: z.string().max(120).optional(),
});

const historyQuery = z.object({
  from: dateKey.optional(),
  to: dateKey.optional(),
});

const rangeQuery = z
  .object({ from: dateKey, to: dateKey })
  .refine((v) => v.from <= v.to, { message: 'from must not be after to', path: ['from'] });

const staffIdParam = z.object({ staffId: objectId });

const markSchema = z
  .object({
    staffId: objectId,
    date: dateKey,
    status: z.enum(ATTENDANCE_STATUSES),
    checkInTime: hhmm.optional(),
    checkOutTime: hhmm.optional(),
    notes: z.string().max(500).optional(),
  })
  .refine((v) => !v.checkInTime || !v.checkOutTime || v.checkInTime < v.checkOutTime, {
    message: 'checkOutTime must be after checkInTime',
    path: ['checkOutTime'],
  });

const bulkSchema = z.object({
  date: dateKey,
  status: z.enum(['present', 'absent', 'on_leave']).default('present'),
  staffIds: z.array(objectId).min(1).max(500),
});

module.exports = { dailyQuery, historyQuery, rangeQuery, staffIdParam, markSchema, bulkSchema };
