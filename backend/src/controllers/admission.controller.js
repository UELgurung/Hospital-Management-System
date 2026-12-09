'use strict';
const asyncHandler = require('../utils/asyncHandler');
const { success, created } = require('../utils/apiResponse');
const service = require('../services/admission.service');

const list = asyncHandler(async (req, res) => {
  const result = await service.list(req.query);
  return success(res, result.items, { meta: result.meta });
});
const admit = asyncHandler(async (req, res) => created(res, await service.admit(req.body, req.user.id)));
const discharge = asyncHandler(async (req, res) => success(res, await service.discharge(req.params.id, req.body.dischargeNotes)));
const transfer = asyncHandler(async (req, res) => success(res, await service.transfer(req.params.id, req.body.bedId, req.body.reason)));
module.exports = { list, admit, discharge, transfer };
