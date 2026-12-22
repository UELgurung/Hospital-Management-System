'use strict';

const crypto = require('crypto');
const Staff = require('../models/Staff');
const Department = require('../models/Department');
const Attendance = require('../models/Attendance');
const asyncHandler = require('../utils/asyncHandler');
const { success, created, ApiError } = require('../utils/apiResponse');
const { paginateQuery } = require('../utils/paginate');

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const POPULATE = [{ path: 'departmentId', select: 'name' }];

async function assertDepartment(id) {
  if (id && !(await Department.exists({ _id: id }))) {
    throw ApiError.badRequest('departmentId does not refer to an existing department');
  }
}

async function generateCode() {
  for (let i = 0; i < 5; i += 1) {
    const code = `STF-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    if (!(await Staff.exists({ employeeCode: code }))) return code;
  }
  throw ApiError.internal('Could not generate an employee code');
}

function translateDuplicate(err) {
  if (err?.code === 11000) throw ApiError.conflict('That employee code is already in use');
  throw err;
}

const list = asyncHandler(async (req, res) => {
  const { search, staffRole, departmentId, includeInactive } = req.query;
  const filter = {};
  if (includeInactive !== 'true') filter.isActive = true;
  if (staffRole) filter.staffRole = staffRole;
  if (departmentId) filter.departmentId = departmentId;
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ name: rx }, { employeeCode: rx }, { email: rx }];
  }

  const { items, meta } = await paginateQuery(Staff, filter, {
    query: req.query,
    sort: { name: 1 },
    populate: POPULATE,
  });
  return success(res, items, { meta });
});

const getById = asyncHandler(async (req, res) => {
  const staff = await Staff.findById(req.params.id).populate(POPULATE);
  if (!staff) throw ApiError.notFound('Staff member not found');
  return success(res, staff);
});

const create = asyncHandler(async (req, res) => {
  await assertDepartment(req.body.departmentId);
  const employeeCode = req.body.employeeCode || (await generateCode());
  try {
    const staff = await Staff.create({ ...req.body, employeeCode });
    return created(res, await staff.populate(POPULATE));
  } catch (err) {
    return translateDuplicate(err);
  }
});

const update = asyncHandler(async (req, res) => {
  const staff = await Staff.findById(req.params.id);
  if (!staff) throw ApiError.notFound('Staff member not found');
  await assertDepartment(req.body.departmentId);
  Object.assign(staff, req.body);
  try {
    await staff.save();
  } catch (err) {
    translateDuplicate(err);
  }
  return success(res, await staff.populate(POPULATE));
});

/** Soft delete when attendance history exists; hard delete otherwise. */
const remove = asyncHandler(async (req, res) => {
  const staff = await Staff.findById(req.params.id);
  if (!staff) throw ApiError.notFound('Staff member not found');

  if (await Attendance.exists({ staffId: staff._id })) {
    staff.isActive = false;
    await staff.save();
    return success(res, {
      deactivated: true,
      reason: 'Attendance history exists — staff member deactivated instead of deleted',
      staff,
    });
  }
  await staff.deleteOne();
  return success(res, { deleted: true, id: req.params.id });
});

module.exports = { list, getById, create, update, remove };
