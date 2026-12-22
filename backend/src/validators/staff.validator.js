'use strict';

const { z } = require('zod');
const { objectId, paginationQuery } = require('./common.validator');
const { STAFF_ROLES } = require('../models/Staff');

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must be HH:mm');

const baseStaff = z.object({
  employeeCode: z.string().min(2).max(30).optional(),
  name: z.string().min(2).max(120),
  email: z.string().email().optional(),
  phone: z.string().max(30).optional(),
  staffRole: z.enum(STAFF_ROLES),
  departmentId: objectId.optional(),
  shiftStart: hhmm.optional(),
  shiftEnd: hhmm.optional(),
  joinedOn: z.coerce.date().optional(),
});

const shiftOrder = (v) => !v.shiftStart || !v.shiftEnd || v.shiftStart < v.shiftEnd;
const shiftMsg = { message: 'shiftEnd must be after shiftStart', path: ['shiftEnd'] };

const createStaffSchema = baseStaff.refine(shiftOrder, shiftMsg);

const updateStaffSchema = baseStaff
  .partial()
  .extend({ isActive: z.boolean().optional() })
  .refine(shiftOrder, shiftMsg);

const listStaffQuery = paginationQuery.extend({
  search: z.string().max(120).optional(),
  staffRole: z.enum(STAFF_ROLES).optional(),
  departmentId: objectId.optional(),
  includeInactive: z.enum(['true', 'false']).optional(),
});

module.exports = { createStaffSchema, updateStaffSchema, listStaffQuery };
