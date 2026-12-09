'use strict';

const express = require('express');
const controller = require('../controllers/lab.controller');
const { authenticate } = require('../middleware/auth.middleware');
const { requirePermission, RESOURCES, ACTIONS } = require('../middleware/rbac.middleware');
const { validate } = require('../middleware/validate.middleware');
const { idParam } = require('../validators/common.validator');
const schemas = require('../validators/lab.validator');

const router = express.Router();
router.use(authenticate);

router.get('/summary', requirePermission(RESOURCES.LAB_ORDER, ACTIONS.READ), controller.summary);

router.get(
  '/tests',
  requirePermission(RESOURCES.LAB_TEST, ACTIONS.READ),
  validate({ query: schemas.listLabTestsQuery }),
  controller.listTests
);
router.post(
  '/tests',
  requirePermission(RESOURCES.LAB_TEST, ACTIONS.CREATE),
  validate({ body: schemas.createLabTestSchema }),
  controller.createTest
);
router.patch(
  '/tests/:id',
  requirePermission(RESOURCES.LAB_TEST, ACTIONS.UPDATE),
  validate({ params: idParam, body: schemas.updateLabTestSchema }),
  controller.updateTest
);
router.delete(
  '/tests/:id',
  requirePermission(RESOURCES.LAB_TEST, ACTIONS.DELETE),
  validate({ params: idParam }),
  controller.deactivateTest
);

router.get(
  '/orders',
  requirePermission(RESOURCES.LAB_ORDER, ACTIONS.READ),
  validate({ query: schemas.listLabOrdersQuery }),
  controller.listOrders
);
router.post(
  '/orders',
  requirePermission(RESOURCES.LAB_ORDER, ACTIONS.CREATE),
  validate({ body: schemas.createLabOrderSchema }),
  controller.createOrder
);
router.get(
  '/orders/:id',
  requirePermission(RESOURCES.LAB_ORDER, ACTIONS.READ),
  validate({ params: idParam }),
  controller.getOrder
);
router.patch(
  '/orders/:id/status',
  requirePermission(RESOURCES.LAB_ORDER, ACTIONS.UPDATE),
  validate({ params: idParam, body: schemas.updateLabStatusSchema }),
  controller.updateStatus
);
router.patch(
  '/orders/:id/results',
  requirePermission(RESOURCES.LAB_ORDER, ACTIONS.UPDATE),
  validate({ params: idParam, body: schemas.recordResultsSchema }),
  controller.recordResults
);

module.exports = router;
