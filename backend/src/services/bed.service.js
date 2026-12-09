'use strict';
const Bed = require('../models/Bed');
const Ward = require('../models/Ward');
const Admission = require('../models/Admission');
const { ApiError } = require('../utils/apiResponse');
const { paginateQuery } = require('../utils/paginate');

async function list(query = {}) {
  const filter = { isActive: true };
  if (query.wardId) filter.wardId = query.wardId;
  if (query.status) filter.status = query.status;
  if (query.search) filter.bedNumber = new RegExp(query.search, 'i');
  return paginateQuery(Bed, filter, { query, sort: { bedNumber: 1 }, populate: [{ path: 'wardId', select: 'name code type floor' }] });
}
async function create(payload) {
  const ward = await Ward.findOne({ _id: payload.wardId, isActive: true });
  if (!ward) throw ApiError.notFound('Active ward not found');
  return Bed.create(payload);
}
async function update(id, payload) {
  const bed = await Bed.findById(id);
  if (!bed || !bed.isActive) throw ApiError.notFound('Bed not found');
  if (payload.status === 'available') {
    const active = await Admission.exists({ bedId: id, status: 'admitted' });
    if (active) throw ApiError.conflict('This bed has an active admission and cannot be marked available manually');
  }
  if (bed.status === 'occupied' && payload.status === 'maintenance') {
    throw ApiError.conflict('Discharge or transfer the patient before placing this bed under maintenance');
  }
  Object.assign(bed, payload);
  await bed.save();
  return bed.populate('wardId', 'name code');
}
async function remove(id) {
  const bed = await Bed.findById(id);
  if (!bed) throw ApiError.notFound('Bed not found');
  if (bed.status === 'occupied' || await Admission.exists({ bedId: id, status: 'admitted' })) {
    throw ApiError.conflict('An occupied bed cannot be deactivated');
  }
  bed.isActive = false;
  await bed.save();
  return { deactivated: true, id };
}
async function summary() {
  const [totalBeds, availableBeds, occupiedBeds, maintenanceBeds, wards] = await Promise.all([
    Bed.countDocuments({ isActive: true }),
    Bed.countDocuments({ isActive: true, status: 'available' }),
    Bed.countDocuments({ isActive: true, status: 'occupied' }),
    Bed.countDocuments({ isActive: true, status: 'maintenance' }),
    Ward.countDocuments({ isActive: true }),
  ]);
  return { totalBeds, availableBeds, occupiedBeds, maintenanceBeds, wards };
}
module.exports = { list, create, update, remove, summary };
