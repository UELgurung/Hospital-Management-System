'use strict';

const { z } = require('zod');
const { objectId, dateKey, paginationQuery } = require('./common.validator');

const STATUSES = ['waiting', 'called', 'in_consultation', 'completed', 'skipped', 'cancelled'];

const issueTokenSchema = z.object({
  doctorId: objectId,
  patientId: objectId.optional(), // admin issues on behalf of a walk-in; patients always use their own id
  priority: z.enum(['normal', 'priority', 'emergency']).optional(),
  reason: z.string().trim().max(500).optional(),
});

const callNextSchema = z.object({
  doctorId: objectId.optional(), // doctors default to themselves; admins must send it
  room: z.string().trim().max(40).optional(),
});

const callTokenSchema = z.object({
  room: z.string().trim().max(40).optional(),
});

const noteSchema = z.object({
  notes: z.string().trim().max(1000).optional(),
});

const listTokensQuery = paginationQuery.extend({
  date: dateKey.optional(),
  doctorId: objectId.optional(),
  departmentId: objectId.optional(),
  status: z.enum(STATUSES).optional(),
  open: z.enum(['true', 'false']).optional(),
});

const boardQuery = z.object({
  date: dateKey.optional(),
  departmentId: objectId.optional(),
});

module.exports = {
  issueTokenSchema,
  callNextSchema,
  callTokenSchema,
  noteSchema,
  listTokensQuery,
  boardQuery,
};
