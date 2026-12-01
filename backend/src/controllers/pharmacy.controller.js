'use strict';

const asyncHandler = require('../utils/asyncHandler');
const { success, created } = require('../utils/apiResponse');
const pharmacy = require('../services/pharmacy.service');

const summary = asyncHandler(async (req, res) => success(res, await pharmacy.summary(req.user)));

const listMedicines = asyncHandler(async (req, res) => {
  const { items, meta } = await pharmacy.listMedicines(req.user, req.query);
  return success(res, items, { meta });
});

const createMedicine = asyncHandler(async (req, res) => created(res, await pharmacy.createMedicine(req.user, req.body)));

const updateMedicine = asyncHandler(async (req, res) => (
  success(res, await pharmacy.updateMedicine(req.user, req.params.id, req.body))
));

const deactivateMedicine = asyncHandler(async (req, res) => (
  success(res, await pharmacy.deactivateMedicine(req.user, req.params.id))
));

const listBatches = asyncHandler(async (req, res) => success(res, await pharmacy.listBatches(req.user, req.params.id)));

const receiveStock = asyncHandler(async (req, res) => (
  created(res, await pharmacy.receiveStock(req.user, req.params.id, req.body))
));

const listDispenses = asyncHandler(async (req, res) => {
  const { items, meta } = await pharmacy.listDispenses(req.user, req.query);
  return success(res, items, { meta });
});

const createDispense = asyncHandler(async (req, res) => created(res, await pharmacy.dispense(req.user, req.body)));

const cancelDispense = asyncHandler(async (req, res) => (
  success(res, await pharmacy.cancelDispense(req.user, req.params.id, req.body))
));

const pendingPrescriptions = asyncHandler(async (req, res) => {
  const { items, meta } = await pharmacy.pendingPrescriptions(req.user, req.query);
  return success(res, items, { meta });
});

module.exports = {
  summary,
  listMedicines,
  createMedicine,
  updateMedicine,
  deactivateMedicine,
  listBatches,
  receiveStock,
  listDispenses,
  createDispense,
  cancelDispense,
  pendingPrescriptions,
};
