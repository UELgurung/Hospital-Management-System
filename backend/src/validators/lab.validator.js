'use strict';

const { z } = require('zod');
const { paginationQuery, objectId } = require('./common.validator');
const { LAB_CATEGORIES, SAMPLE_TYPES } = require('../models/LabTest');
const { LAB_ORDER_STATUS, LAB_PRIORITIES, RESULT_FLAGS } = require('../utils/labResult');

const labTestFields = z.object({
  name: z.string().min(2).max(160),
  code: z.string().min(2).max(20),
  category: z.enum(LAB_CATEGORIES).optional(),
  sampleType: z.enum(SAMPLE_TYPES).optional(),
  price: z.coerce.number().min(0),
  unit: z.string().max(40).optional(),
  normalMin: z.coerce.number().optional(),
  normalMax: z.coerce.number().optional(),
  normalRange: z.string().max(200).optional(),
  turnaroundHours: z.coerce.number().int().min(0).optional(),
});

const rangeOrder = (v) => v.normalMin === undefined || v.normalMax === undefined || v.normalMin <= v.normalMax;

const createLabTestSchema = labTestFields.refine(rangeOrder, {
  message: 'normalMin cannot be greater than normalMax',
  path: ['normalMin'],
});

const updateLabTestSchema = labTestFields.partial().extend({
  isActive: z.boolean().optional(),
}).refine(rangeOrder, {
  message: 'normalMin cannot be greater than normalMax',
  path: ['normalMin'],
});

const listLabTestsQuery = paginationQuery.extend({
  search: z.string().max(120).optional(),
  category: z.enum(LAB_CATEGORIES).optional(),
  includeInactive: z.enum(['true', 'false']).optional(),
});

const createLabOrderSchema = z.object({
  patientId: objectId,
  doctorId: objectId.optional(),
  appointmentId: objectId.optional(),
  testIds: z.array(objectId).min(1).max(20),
  priority: z.enum(LAB_PRIORITIES).optional(),
  clinicalNotes: z.string().max(2000).optional(),
});

const listLabOrdersQuery = paginationQuery.extend({
  status: z.enum(LAB_ORDER_STATUS).optional(),
  priority: z.enum(LAB_PRIORITIES).optional(),
  patientId: objectId.optional(),
});

const updateLabStatusSchema = z.object({
  status: z.enum(LAB_ORDER_STATUS),
  reason: z.string().max(500).optional(),
});

const resultLineSchema = z.object({
  itemId: objectId,
  resultValue: z.string().min(1).max(200),
  flag: z.enum(RESULT_FLAGS).optional(),
  remarks: z.string().max(500).optional(),
});

const recordResultsSchema = z.object({
  results: z.array(resultLineSchema).min(1).max(20),
});

module.exports = {
  createLabTestSchema,
  updateLabTestSchema,
  listLabTestsQuery,
  createLabOrderSchema,
  listLabOrdersQuery,
  updateLabStatusSchema,
  recordResultsSchema,
};
