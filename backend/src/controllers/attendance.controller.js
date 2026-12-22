'use strict';

const service = require('../services/attendance.service');
const asyncHandler = require('../utils/asyncHandler');
const { success, created } = require('../utils/apiResponse');

const daily = asyncHandler(async (req, res) => success(res, await service.dailySheet(req.query)));

const mark = asyncHandler(async (req, res) => success(res, await service.mark(req.body, req.user)));

const checkIn = asyncHandler(async (req, res) =>
  created(res, await service.checkIn(req.params.staffId, req.user)));

const checkOut = asyncHandler(async (req, res) =>
  success(res, await service.checkOut(req.params.staffId, req.user)));

const bulk = asyncHandler(async (req, res) => success(res, await service.bulkMark(req.body, req.user)));

const history = asyncHandler(async (req, res) =>
  success(res, await service.history(req.params.staffId, req.query)));

const summary = asyncHandler(async (req, res) => success(res, await service.summaryReport(req.query)));

const remove = asyncHandler(async (req, res) => success(res, await service.remove(req.params.id)));

module.exports = { daily, mark, checkIn, checkOut, bulk, history, summary, remove };
