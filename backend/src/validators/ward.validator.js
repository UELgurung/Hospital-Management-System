'use strict';
const { z } = require('zod');
const { paginationQuery } = require('./common.validator');

const createWardSchema = z.object({
  name: z.string().trim().min(2).max(100),
  code: z.string().trim().min(1).max(20).regex(/^[a-zA-Z0-9_-]+$/),
  type: z.enum(['general', 'icu', 'private', 'emergency', 'maternity', 'paediatric', 'other']).default('general'),
  floor: z.string().trim().max(50).optional(),
  description: z.string().trim().max(500).optional(),
});
const updateWardSchema = createWardSchema.partial().extend({ isActive: z.boolean().optional() });
const listWardsQuery = paginationQuery.extend({
  search: z.string().trim().max(100).optional(),
  includeInactive: z.enum(['true', 'false']).optional(),
});
module.exports = { createWardSchema, updateWardSchema, listWardsQuery };
