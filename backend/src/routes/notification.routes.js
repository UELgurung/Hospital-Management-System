'use strict';

const express = require('express');
const controller = require('../controllers/notification.controller');
const { authenticate } = require('../middleware/auth.middleware');
const { requirePermission, requireRole, RESOURCES, ACTIONS } = require('../middleware/rbac.middleware');
const { validate } = require('../middleware/validate.middleware');
const { idParam } = require('../validators/common.validator');
const { listQuery, prefsBody } = require('../validators/notification.validator');

const router = express.Router();

router.use(authenticate);

router.get(
  '/',
  requirePermission(RESOURCES.NOTIFICATION, ACTIONS.READ),
  validate({ query: listQuery }),
  controller.list
);

router.get(
  '/all',
  requireRole('admin'),
  validate({ query: listQuery }),
  controller.listAll
);

router.get(
  '/unread-count',
  requirePermission(RESOURCES.NOTIFICATION, ACTIONS.READ),
  controller.unread
);

router.get(
  '/preferences',
  requirePermission(RESOURCES.NOTIFICATION, ACTIONS.READ),
  controller.getPreferences
);

router.patch(
  '/preferences',
  requirePermission(RESOURCES.NOTIFICATION, ACTIONS.UPDATE),
  validate({ body: prefsBody }),
  controller.updatePreferences
);

router.post(
  '/read-all',
  requirePermission(RESOURCES.NOTIFICATION, ACTIONS.UPDATE),
  controller.markAllRead
);

router.patch(
  '/:id/read',
  requirePermission(RESOURCES.NOTIFICATION, ACTIONS.UPDATE),
  validate({ params: idParam }),
  controller.markRead
);

router.patch(
  '/:id/unread',
  requirePermission(RESOURCES.NOTIFICATION, ACTIONS.UPDATE),
  validate({ params: idParam }),
  controller.markUnread
);

module.exports = router;
