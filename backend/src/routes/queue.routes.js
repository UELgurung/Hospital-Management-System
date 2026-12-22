'use strict';

const express = require('express');
const controller = require('../controllers/queue.controller');
const { authenticate } = require('../middleware/auth.middleware');
const { requirePermission, requireRole, RESOURCES, ACTIONS } = require('../middleware/rbac.middleware');
const { validate } = require('../middleware/validate.middleware');
const { idParam } = require('../validators/common.validator');
const schemas = require('../validators/queue.validator');

const router = express.Router();
router.use(authenticate);

const Q = RESOURCES.QUEUE_TOKEN;
const staff = requireRole('admin', 'doctor');

/** Patients take a token for themselves; admin issues one for a walk-in. */
router.post('/tokens', requirePermission(Q, ACTIONS.CREATE), validate({ body: schemas.issueTokenSchema }), controller.issue);

/** Role-aware: patient -> own, doctor -> own queue, admin -> all. */
router.get('/tokens', requirePermission(Q, ACTIONS.READ), validate({ query: schemas.listTokensQuery }), controller.list);

/** Patient's own live tokens (position + ETA). */
router.get('/me', requireRole('patient'), controller.mine);

/** Waiting-room board (token labels only, no patient names). */
router.get('/board', requirePermission(Q, ACTIONS.READ), validate({ query: schemas.boardQuery }), controller.board);

/** Desk actions — doctor (own queue) or admin. */
router.post('/call-next', staff, validate({ body: schemas.callNextSchema }), controller.callNext);
router.patch('/tokens/:id/call', staff, validate({ params: idParam, body: schemas.callTokenSchema }), controller.call);
router.patch('/tokens/:id/recall', staff, validate({ params: idParam }), controller.recall);
router.patch('/tokens/:id/start', staff, validate({ params: idParam }), controller.start);
router.patch('/tokens/:id/complete', staff, validate({ params: idParam, body: schemas.noteSchema }), controller.complete);
router.patch('/tokens/:id/skip', staff, validate({ params: idParam, body: schemas.noteSchema }), controller.skip);
router.patch('/tokens/:id/requeue', staff, validate({ params: idParam }), controller.requeue);

/** Patients may cancel their own token; staff may cancel any they own. */
router.patch('/tokens/:id/cancel', requirePermission(Q, ACTIONS.CANCEL), validate({ params: idParam, body: schemas.noteSchema }), controller.cancel);

module.exports = router;
