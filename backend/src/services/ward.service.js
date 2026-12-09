'use strict';
const Ward = require('../models/Ward');
const Bed = require('../models/Bed');
const Admission = require('../models/Admission');
const { ApiError } = require('../utils/apiResponse');
const { paginateQuery } = require('../utils/paginate');

async function list(query = {}) {
  const filter = {};
  if (query.includeInactive !== 'true') filter.isActive = true;
  if (query.search) filter.$or = [
    { name: new RegExp(query.search, 'i') }, { code: new RegExp(query.search, 'i') },
  ];
  const { items, meta } = await paginateQuery(Ward, filter, { query, sort: { name: 1 } });
  const ids = items.map((w) => w._id);
  const counts = await Bed.aggregate([
    { $match: { wardId: { $in: ids }, isActive: true } },
    { $group: { _id: { wardId: '$wardId', status: '$status' }, count: { $sum: 1 } } },
  ]);
  const map = {};
  counts.forEach((x) => { const k = String(x._id.wardId); map[k] ||= { totalBeds: 0, availableBeds: 0, occupiedBeds: 0, maintenanceBeds: 0 }; map[k].totalBeds += x.count; map[k][`${x._id.status}Beds`] = x.count; });
  return { items: items.map((w) => ({ ...w.toObject(), ...(map[String(w._id)] || { totalBeds: 0, availableBeds: 0, occupiedBeds: 0, maintenanceBeds: 0 }) })), meta };
}
async function create(payload) { return Ward.create({ ...payload, code: payload.code.toUpperCase() }); }
async function update(id, payload) {
  const ward = await Ward.findById(id);
  if (!ward) throw ApiError.notFound('Ward not found');
  Object.assign(ward, payload);
  await ward.save();
  return ward;
}
async function remove(id) {
  const ward = await Ward.findById(id);
  if (!ward) throw ApiError.notFound('Ward not found');
  const bedCount = await Bed.countDocuments({ wardId: id, isActive: true });
  const activeAdmissions = await Admission.countDocuments({ wardId: id, status: 'admitted' });
  if (bedCount || activeAdmissions) throw ApiError.conflict('Remove or deactivate the ward beds and complete admissions before deleting this ward');
  await ward.deleteOne();
  return { deleted: true, id };
}
module.exports = { list, create, update, remove };
