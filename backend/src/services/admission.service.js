'use strict';
const mongoose = require('mongoose');
const Admission = require('../models/Admission');
const Patient = require('../models/Patient');
const Doctor = require('../models/Doctor');
const Bed = require('../models/Bed');
const { ApiError } = require('../utils/apiResponse');
const { paginateQuery } = require('../utils/paginate');

async function list(query = {}) {
  const filter = {};
  if (query.status) filter.status = query.status;
  if (query.patientId) filter.patientId = query.patientId;
  return paginateQuery(Admission, filter, {
    query, sort: { admissionDate: -1 },
    populate: [
      { path: 'patientId', populate: { path: 'userId', select: 'name email phone' } },
      { path: 'doctorId', populate: { path: 'userId', select: 'name email' } },
      { path: 'wardId', select: 'name code type floor' },
      { path: 'bedId', select: 'bedNumber status type' },
    ],
  });
}
async function admit(payload, userId) {
  const [patient, doctor] = await Promise.all([
    Patient.findById(payload.patientId),
    Doctor.findById(payload.doctorId),
  ]);
  if (!patient) throw ApiError.notFound('Patient not found');
  if (!doctor) throw ApiError.notFound('Doctor not found');
  const existing = await Admission.exists({ patientId: patient._id, status: 'admitted' });
  if (existing) throw ApiError.conflict('This patient already has an active admission');
  const bed = await Bed.findOneAndUpdate(
    { _id: payload.bedId, isActive: true, status: 'available' },
    { $set: { status: 'occupied' } },
    { new: true }
  );
  if (!bed) throw ApiError.conflict('The selected bed is no longer available');
  const ward = await require('../models/Ward').findOne({ _id: bed.wardId, isActive: true });
  if (!ward) {
    await Bed.updateOne({ _id: bed._id, status: 'occupied' }, { $set: { status: 'available' } });
    throw ApiError.conflict('The selected bed does not belong to an active ward');
  }
  try {
    const admission = await Admission.create({
      patientId: patient._id, doctorId: doctor._id, bedId: bed._id, wardId: ward._id,
      admissionDate: payload.admissionDate || new Date(), admissionReason: payload.admissionReason,
      admittedBy: userId,
    });
    return admission;
  } catch (err) {
    await Bed.updateOne({ _id: bed._id, status: 'occupied' }, { $set: { status: 'available' } });
    if (err.code === 11000) throw ApiError.conflict('A duplicate admission or bed allocation was detected');
    throw err;
  }
}
async function discharge(id, notes) {
  const admission = await Admission.findOne({ _id: id, status: 'admitted' });
  if (!admission) throw ApiError.notFound('Active admission not found');
  admission.status = 'discharged';
  admission.dischargeDate = new Date();
  admission.dischargeNotes = notes || '';
  await admission.save();
  await Bed.updateOne({ _id: admission.bedId, status: 'occupied' }, { $set: { status: 'available' } });
  return admission;
}
async function transfer(id, newBedId, reason) {
  const admission = await Admission.findOne({ _id: id, status: 'admitted' });
  if (!admission) throw ApiError.notFound('Active admission not found');
  if (String(admission.bedId) === String(newBedId)) throw ApiError.badRequest('Patient is already assigned to this bed');
  const nextBed = await Bed.findOneAndUpdate(
    { _id: newBedId, isActive: true, status: 'available' },
    { $set: { status: 'occupied' } }, { new: true }
  );
  if (!nextBed) throw ApiError.conflict('The destination bed is not available');
  const Ward = require('../models/Ward');
  const nextWard = await Ward.findOne({ _id: nextBed.wardId, isActive: true });
  if (!nextWard) {
    await Bed.updateOne({ _id: nextBed._id, status: 'occupied' }, { $set: { status: 'available' } });
    throw ApiError.conflict('Destination ward is inactive');
  }
  const oldBedId = admission.bedId;
  try {
    admission.bedId = nextBed._id;
    admission.wardId = nextWard._id;
    admission.transferHistory.push({ fromBedId: oldBedId, toBedId: nextBed._id, reason: reason || '', transferredAt: new Date() });
    await admission.save();
    await Bed.updateOne({ _id: oldBedId, status: 'occupied' }, { $set: { status: 'available' } });
    return admission;
  } catch (err) {
    await Bed.updateOne({ _id: nextBed._id, status: 'occupied' }, { $set: { status: 'available' } });
    throw err;
  }
}
module.exports = { list, admit, discharge, transfer };
