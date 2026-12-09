'use strict';
const express = require('express');
const controller = require('../controllers/admission.controller');
const { authenticate } = require('../middleware/auth.middleware');
const { requireRole } = require('../middleware/rbac.middleware');
const { validate } = require('../middleware/validate.middleware');
const { idParam } = require('../validators/common.validator');
const schemas = require('../validators/admission.validation');

const router = express.Router();
router.use(authenticate, requireRole('admin'));
router.get('/', validate({ query: schemas.listAdmissionsQuery }), controller.list);
router.post('/', validate({ body: schemas.createAdmissionSchema }), controller.admit);
router.patch('/:id/discharge', validate({ params: idParam, body: schemas.dischargeSchema }), controller.discharge);
router.patch('/:id/transfer', validate({ params: idParam, body: schemas.transferSchema }), controller.transfer);
module.exports = router;
