'use strict';
const asyncHandler = require('../utils/asyncHandler');
const { success, created } = require('../utils/apiResponse');
const service = require('../services/bed.service');

const list = asyncHandler(async (req, res) => {
  const result = await service.list(req.query);
  return success(res, result.items, { meta: result.meta });
});
const summary = asyncHandler(async (_req, res) => success(res, await service.summary()));
const create = asyncHandler(async (req, res) => created(res, await service.create(req.body)));
const update = asyncHandler(async (req, res) => success(res, await service.update(req.params.id, req.body)));
const remove = asyncHandler(async (req, res) => success(res, await service.remove(req.params.id)));
module.exports = { list, summary, create, update, remove };
