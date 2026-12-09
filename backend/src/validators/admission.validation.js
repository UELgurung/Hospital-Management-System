'use strict';
const { z } = require('zod');
const { paginationQuery } = require('./common.validator');

const createAdmissionSchema = z.object({
  patientId: z.string().regex(/^[0-9a-fA-F]{24}$/),
  doctorId: z.string().regex(/^[0-9a-fA-F]{24}$/),
  bedId: z.string().regex(/^[0-9a-fA-F]{24}$/),
  admissionDate: z.coerce.date().optional(),
  admissionReason: z.string().trim().min(3).max(1000),
});
const dischargeSchema = z.object({ dischargeNotes: z.string().trim().max(1000).optional() });
const transferSchema = z.object({ bedId: z.string().regex(/^[0-9a-fA-F]{24}$/), reason: z.string().trim().max(500).optional() });
const listAdmissionsQuery = paginationQuery.extend({
  status: z.enum(['admitted', 'discharged', 'transferred']).optional(),
  patientId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional(),
});
module.exports = { createAdmissionSchema, dischargeSchema, transferSchema, listAdmissionsQuery };
