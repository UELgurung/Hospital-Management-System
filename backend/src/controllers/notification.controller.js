'use strict';

const asyncHandler = require('../utils/asyncHandler');
const { success } = require('../utils/apiResponse');
const service = require('../services/notification.service');

const list = asyncHandler(async (req, res) => {
  const { items, meta } = await service.listMine(req.user, req.query);
  return success(res, items, { meta });
});

const listAll = asyncHandler(async (req, res) => {
  const { items, meta } = await service.listAll(req.user, req.query);
  return success(res, items, { meta });
});

const unread = asyncHandler(async (req, res) => {
  const data = await service.unreadCount(req.user);
  return success(res, data);
});

const markRead = asyncHandler(async (req, res) => {
  const notification = await service.markRead(req.user, req.params.id);
  return success(res, notification);
});

const markUnread = asyncHandler(async (req, res) => {
  const notification = await service.markUnread(req.user, req.params.id);
  return success(res, notification);
});

const markAllRead = asyncHandler(async (req, res) => {
  const data = await service.markAllRead(req.user);
  return success(res, data);
});

const getPreferences = asyncHandler(async (req, res) => {
  const data = await service.getPreferences(req.user);
  return success(res, data);
});

const updatePreferences = asyncHandler(async (req, res) => {
  const data = await service.updatePreferences(req.user, req.body);
  return success(res, data);
});

module.exports = {
  list,
  listAll,
  unread,
  markRead,
  markUnread,
  markAllRead,
  getPreferences,
  updatePreferences,
};
