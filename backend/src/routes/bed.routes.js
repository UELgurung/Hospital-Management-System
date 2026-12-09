'use strict';
const express = require('express');
const controller = require('../controllers/bed.controller');
const { authenticate } = require('../middleware/auth.middleware');
const { requireRole } = require('../middleware/rbac.middleware');
const { validate } = require('../middleware/validate.middleware');
const { idParam } = require('../validators/common.validator');
const schemas = require('../validators/bed.validation');

const router = express.Router();
router.use(authenticate, requireRole('admin'));
router.get('/summary', controller.summary);
router.get('/', validate({ query: schemas.listBedsQuery }), controller.list);
router.post('/', validate({ body: schemas.createBedSchema }), controller.create);
router.patch('/:id', validate({ params: idParam, body: schemas.updateBedSchema }), controller.update);
router.delete('/:id', validate({ params: idParam }), controller.remove);
module.exports = router;
