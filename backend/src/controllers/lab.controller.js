'use strict';

const asyncHandler = require('../utils/asyncHandler');
const { success, created } = require('../utils/apiResponse');
const lab = require('../services/lab.service');

const summary = asyncHandler(async (req, res) => success(res, await lab.summary(req.user)));

const listTests = asyncHandler(async (req, res) => {
  const { items, meta } = await lab.listTests(req.user, req.query);
  return success(res, items, { meta });
});

const createTest = asyncHandler(async (req, res) => created(res, await lab.createTest(req.user, req.body)));

const updateTest = asyncHandler(async (req, res) => success(res, await lab.updateTest(req.user, req.params.id, req.body)));

const deactivateTest = asyncHandler(async (req, res) => success(res, await lab.deactivateTest(req.user, req.params.id)));

const listOrders = asyncHandler(async (req, res) => {
  const { items, meta } = await lab.listOrders(req.user, req.query);
  return success(res, items, { meta });
});

const getOrder = asyncHandler(async (req, res) => success(res, await lab.getOrder(req.user, req.params.id)));

const createOrder = asyncHandler(async (req, res) => created(res, await lab.createOrder(req.user, req.body)));

const updateStatus = asyncHandler(async (req, res) => (
  success(res, await lab.updateStatus(req.user, req.params.id, req.body))
));

const recordResults = asyncHandler(async (req, res) => (
  success(res, await lab.recordResults(req.user, req.params.id, req.body))
));

module.exports = {
  summary,
  listTests,
  createTest,
  updateTest,
  deactivateTest,
  listOrders,
  getOrder,
  createOrder,
  updateStatus,
  recordResults,
};
