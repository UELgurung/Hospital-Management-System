'use strict';

const express = require('express');
const controller = require('../controllers/pharmacy.controller');
const { authenticate } = require('../middleware/auth.middleware');
const { requirePermission, RESOURCES, ACTIONS } = require('../middleware/rbac.middleware');
const { validate } = require('../middleware/validate.middleware');
const { idParam } = require('../validators/common.validator');
const schemas = require('../validators/pharmacy.validator');

const router = express.Router();
router.use(authenticate);

router.get('/summary', requirePermission(RESOURCES.MEDICINE, ACTIONS.READ), controller.summary);

router.get(
  '/medicines',
  requirePermission(RESOURCES.MEDICINE, ACTIONS.READ),
  validate({ query: schemas.listMedicinesQuery }),
  controller.listMedicines
);
router.post(
  '/medicines',
  requirePermission(RESOURCES.MEDICINE, ACTIONS.CREATE),
  validate({ body: schemas.createMedicineSchema }),
  controller.createMedicine
);
router.patch(
  '/medicines/:id',
  requirePermission(RESOURCES.MEDICINE, ACTIONS.UPDATE),
  validate({ params: idParam, body: schemas.updateMedicineSchema }),
  controller.updateMedicine
);
router.delete(
  '/medicines/:id',
  requirePermission(RESOURCES.MEDICINE, ACTIONS.DELETE),
  validate({ params: idParam }),
  controller.deactivateMedicine
);
router.get(
  '/medicines/:id/batches',
  requirePermission(RESOURCES.STOCK, ACTIONS.READ),
  validate({ params: idParam }),
  controller.listBatches
);
router.post(
  '/medicines/:id/batches',
  requirePermission(RESOURCES.STOCK, ACTIONS.CREATE),
  validate({ params: idParam, body: schemas.receiveStockSchema }),
  controller.receiveStock
);

router.get(
  '/queue',
  requirePermission(RESOURCES.PRESCRIPTION, ACTIONS.READ),
  controller.pendingPrescriptions
);
router.get(
  '/dispenses',
  requirePermission(RESOURCES.DISPENSE, ACTIONS.READ),
  validate({ query: schemas.listDispensesQuery }),
  controller.listDispenses
);
router.post(
  '/dispenses',
  requirePermission(RESOURCES.DISPENSE, ACTIONS.CREATE),
  validate({ body: schemas.createDispenseSchema }),
  controller.createDispense
);
router.post(
  '/dispenses/:id/cancel',
  requirePermission(RESOURCES.DISPENSE, ACTIONS.CANCEL),
  validate({ params: idParam, body: schemas.cancelDispenseSchema }),
  controller.cancelDispense
);

module.exports = router;
