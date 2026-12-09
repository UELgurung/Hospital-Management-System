'use strict';
const express = require('express');
const controller = require('../controllers/ward.controller');
const { authenticate } = require('../middleware/auth.middleware');
const { requireRole } = require('../middleware/rbac.middleware');
const { validate } = require('../middleware/validate.middleware');
const { idParam } = require('../validators/common.validator');
const schemas = require('../validators/ward.validator');

const router = express.Router();
router.use(authenticate, requireRole('admin'));
router.get('/', validate({ query: schemas.listWardsQuery }), controller.list);
router.post('/', validate({ body: schemas.createWardSchema }), controller.create);
router.patch('/:id', validate({ params: idParam, body: schemas.updateWardSchema }), controller.update);
router.delete('/:id', validate({ params: idParam }), controller.remove);
module.exports = router;
