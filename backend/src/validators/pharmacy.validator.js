'use strict';

const { z } = require('zod');
const { paginationQuery, objectId, dateKey } = require('./common.validator');
const { MEDICINE_CATEGORIES, MEDICINE_FORMS } = require('../models/Medicine');
const { DISPENSE_STATUS } = require('../models/Dispense');

const createMedicineSchema = z.object({
  name: z.string().min(2).max(160),
  genericName: z.string().max(160).optional(),
  category: z.enum(MEDICINE_CATEGORIES).optional(),
  strength: z.string().min(1).max(60),
  form: z.enum(MEDICINE_FORMS).optional(),
  manufacturer: z.string().max(160).optional(),
  unitPrice: z.coerce.number().min(0),
  reorderLevel: z.coerce.number().int().min(0).optional(),
});

const updateMedicineSchema = createMedicineSchema.partial().extend({
  isActive: z.boolean().optional(),
});

const listMedicinesQuery = paginationQuery.extend({
  search: z.string().max(120).optional(),
  category: z.enum(MEDICINE_CATEGORIES).optional(),
  includeInactive: z.enum(['true', 'false']).optional(),
  lowStock: z.enum(['true', 'false']).optional(),
});

const receiveStockSchema = z.object({
  batchNumber: z.string().min(1).max(60),
  quantity: z.coerce.number().int().min(1),
  expiryDate: dateKey,
  costPrice: z.coerce.number().min(0).optional(),
  supplier: z.string().max(160).optional(),
});

const dispenseItemSchema = z.object({
  medicineId: objectId,
  quantity: z.coerce.number().int().min(1),
});

const createDispenseSchema = z.object({
  patientId: objectId,
  prescriptionId: objectId.optional(),
  notes: z.string().max(1000).optional(),
  items: z.array(dispenseItemSchema).min(1).max(30),
});

const cancelDispenseSchema = z.object({
  reason: z.string().max(500).optional(),
});

const listDispensesQuery = paginationQuery.extend({
  status: z.enum(DISPENSE_STATUS).optional(),
  patientId: objectId.optional(),
});

module.exports = {
  createMedicineSchema,
  updateMedicineSchema,
  listMedicinesQuery,
  receiveStockSchema,
  createDispenseSchema,
  cancelDispenseSchema,
  listDispensesQuery,
};
