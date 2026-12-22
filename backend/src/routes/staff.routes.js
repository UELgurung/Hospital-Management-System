'use strict';

const express = require('express');
const controller = require('../controllers/staff.controller');
const { authenticate } = require('../middleware/auth.middleware');
const { requirePermission, RESOURCES, ACTIONS } = require('../middleware/rbac.middleware');
const { validate } = require('../middleware/validate.middleware');
const { idParam } = require('../validators/common.validator');
const schemas = require('../validators/staff.validator');

const router = express.Router();

router.use(authenticate);

router.get('/', requirePermission(RESOURCES.STAFF, ACTIONS.READ), validate({ query: schemas.listStaffQuery }), controller.list);
router.get('/:id', requirePermission(RESOURCES.STAFF, ACTIONS.READ), validate({ params: idParam }), controller.getById);
router.post('/', requirePermission(RESOURCES.STAFF, ACTIONS.CREATE), validate({ body: schemas.createStaffSchema }), controller.create);
router.patch(
  '/:id',
  requirePermission(RESOURCES.STAFF, ACTIONS.UPDATE),
  validate({ params: idParam, body: schemas.updateStaffSchema }),
  controller.update
);
router.delete('/:id', requirePermission(RESOURCES.STAFF, ACTIONS.DELETE), validate({ params: idParam }), controller.remove);

module.exports = router;
