'use strict';
const { z } = require('zod');
const { paginationQuery, idParam } = require('./common.validator');

const createBedSchema = z.object({
  bedNumber: z.string().trim().min(1).max(30),
  wardId: z.string().regex(/^[0-9a-fA-F]{24}$/),
  type: z.enum(['standard', 'icu', 'electric', 'paediatric', 'other']).default('standard'),
  notes: z.string().trim().max(300).optional(),
});
const updateBedSchema = z.object({
  bedNumber: z.string().trim().min(1).max(30).optional(),
  type: z.enum(['standard', 'icu', 'electric', 'paediatric', 'other']).optional(),
  status: z.enum(['available', 'maintenance']).optional(),
  notes: z.string().trim().max(300).optional(),
  isActive: z.boolean().optional(),
});
const listBedsQuery = paginationQuery.extend({
  wardId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional(),
  status: z.enum(['available', 'occupied', 'maintenance']).optional(),
  search: z.string().trim().max(50).optional(),
});
module.exports = { createBedSchema, updateBedSchema, listBedsQuery, idParam };
