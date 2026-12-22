'use strict';

const express = require('express');
const controller = require('../controllers/attendance.controller');
const { authenticate } = require('../middleware/auth.middleware');
const { requirePermission, RESOURCES, ACTIONS } = require('../middleware/rbac.middleware');
const { validate } = require('../middleware/validate.middleware');
const { idParam } = require('../validators/common.validator');
const schemas = require('../validators/attendance.validator');

const router = express.Router();

router.use(authenticate);

const R = RESOURCES.ATTENDANCE;

router.get('/', requirePermission(R, ACTIONS.READ), validate({ query: schemas.dailyQuery }), controller.daily);
router.get('/summary', requirePermission(R, ACTIONS.READ), validate({ query: schemas.rangeQuery }), controller.summary);
router.get(
  '/staff/:staffId',
  requirePermission(R, ACTIONS.READ),
  validate({ params: schemas.staffIdParam, query: schemas.historyQuery }),
  controller.history
);

router.post('/mark', requirePermission(R, ACTIONS.CREATE), validate({ body: schemas.markSchema }), controller.mark);
router.post('/bulk', requirePermission(R, ACTIONS.CREATE), validate({ body: schemas.bulkSchema }), controller.bulk);
router.post(
  '/staff/:staffId/check-in',
  requirePermission(R, ACTIONS.CREATE),
  validate({ params: schemas.staffIdParam }),
  controller.checkIn
);
router.post(
  '/staff/:staffId/check-out',
  requirePermission(R, ACTIONS.UPDATE),
  validate({ params: schemas.staffIdParam }),
  controller.checkOut
);
router.delete('/:id', requirePermission(R, ACTIONS.DELETE), validate({ params: idParam }), controller.remove);

module.exports = router;
