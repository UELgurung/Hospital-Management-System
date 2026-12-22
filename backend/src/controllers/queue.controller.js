'use strict';

const asyncHandler = require('../utils/asyncHandler');
const { success, created } = require('../utils/apiResponse');
const service = require('../services/queue.service');

const issue = asyncHandler(async (req, res) => created(res, await service.issueToken(req.user, req.body)));

const list = asyncHandler(async (req, res) => {
  const { items, meta } = await service.listTokens(req.user, req.query);
  return success(res, items, { meta });
});

const mine = asyncHandler(async (req, res) => success(res, await service.myTokens(req.user)));
const board = asyncHandler(async (req, res) => success(res, await service.board(req.user, req.query)));

const callNext = asyncHandler(async (req, res) => success(res, await service.callNext(req.user, req.body)));
const call = asyncHandler(async (req, res) => success(res, await service.callToken(req.user, req.params.id, req.body)));
const recall = asyncHandler(async (req, res) => success(res, await service.recall(req.user, req.params.id)));
const start = asyncHandler(async (req, res) => success(res, await service.start(req.user, req.params.id)));
const complete = asyncHandler(async (req, res) => success(res, await service.complete(req.user, req.params.id, req.body)));
const skip = asyncHandler(async (req, res) => success(res, await service.skip(req.user, req.params.id, req.body)));
const requeue = asyncHandler(async (req, res) => success(res, await service.requeue(req.user, req.params.id)));
const cancel = asyncHandler(async (req, res) => success(res, await service.cancel(req.user, req.params.id, req.body)));

module.exports = { issue, list, mine, board, callNext, call, recall, start, complete, skip, requeue, cancel };
