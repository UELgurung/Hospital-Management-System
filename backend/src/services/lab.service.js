'use strict';

const LabTest = require('../models/LabTest');
const LabOrder = require('../models/LabOrder');
const Patient = require('../models/Patient');
const Doctor = require('../models/Doctor');
const Appointment = require('../models/Appointment');
const { ApiError } = require('../utils/apiResponse');
const { paginateQuery } = require('../utils/paginate');
const {
  assertTransition,
  interpretResult,
  formatRange,
  LabWorkflowError,
} = require('../utils/labResult');
const rbac = require('./rbac.service');
const logger = require('../utils/logger');

const { RESOURCES, ACTIONS } = rbac;

const POPULATE_ORDER = [
  { path: 'patientId', populate: { path: 'userId', select: 'name email' } },
  { path: 'doctorId', populate: { path: 'userId', select: 'name' } },
  { path: 'reportedBy', select: 'name' },
];

function nextOrderNumber() {
  const day = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `LAB-${day}-${rand}`;
}

async function listTests(user, query) {
  rbac.assertCan(user, RESOURCES.LAB_TEST, ACTIONS.READ);
  const filter = {};
  if (query.includeInactive !== 'true') filter.isActive = true;
  if (query.category) filter.category = query.category;
  if (query.search) {
    const rx = new RegExp(query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ name: rx }, { code: rx }];
  }
  return paginateQuery(LabTest, filter, { query, sort: { name: 1 } });
}

async function createTest(user, payload) {
  rbac.assertCan(user, RESOURCES.LAB_TEST, ACTIONS.CREATE);
  const test = await LabTest.create({
    ...payload,
    code: payload.code.toUpperCase(),
    normalRange: payload.normalRange || formatRange(payload.normalMin, payload.normalMax, payload.unit),
  });
  return test;
}

async function updateTest(user, id, payload) {
  rbac.assertCan(user, RESOURCES.LAB_TEST, ACTIONS.UPDATE);
  const test = await LabTest.findById(id);
  if (!test) throw ApiError.notFound('Lab test not found');
  if (payload.code) payload.code = payload.code.toUpperCase();
  Object.assign(test, payload);
  if (payload.normalMin !== undefined || payload.normalMax !== undefined || payload.unit !== undefined) {
    if (!payload.normalRange) {
      test.normalRange = formatRange(test.normalMin, test.normalMax, test.unit);
    }
  }
  await test.save();
  return test;
}

async function deactivateTest(user, id) {
  rbac.assertCan(user, RESOURCES.LAB_TEST, ACTIONS.DELETE);
  const test = await LabTest.findById(id);
  if (!test) throw ApiError.notFound('Lab test not found');
  test.isActive = false;
  await test.save();
  return { deactivated: true, test };
}

async function assertCanOrderFor(user, patientId) {
  const patient = await Patient.findById(patientId);
  if (!patient) throw ApiError.notFound('Patient not found');
  if (user.role === 'doctor') {
    const treated = await Appointment.exists({ doctorId: user.doctorId, patientId });
    if (!treated) throw ApiError.forbidden('You can only order tests for patients you treat');
  }
  return patient;
}

async function createOrder(user, payload) {
  rbac.assertCan(user, RESOURCES.LAB_ORDER, ACTIONS.CREATE);
  const patient = await assertCanOrderFor(user, payload.patientId);

  let doctorId = user.doctorId;
  let appointment = null;
  if (payload.appointmentId) {
    appointment = await Appointment.findById(payload.appointmentId);
    if (!appointment) throw ApiError.notFound('Appointment not found');
    if (String(appointment.patientId) !== String(patient._id)) {
      throw ApiError.unprocessable('Appointment does not belong to this patient');
    }
    if (user.role === 'doctor' && String(appointment.doctorId) !== String(user.doctorId)) {
      throw ApiError.forbidden('You can only attach your own appointments');
    }
    doctorId = appointment.doctorId;
  } else if (user.role === 'admin') {
    if (!payload.doctorId) {
      throw ApiError.unprocessable('Name the requesting doctor for this order');
    }
    const doctor = await Doctor.findById(payload.doctorId);
    if (!doctor) throw ApiError.notFound('Doctor not found');
    doctorId = doctor._id;
  }

  if (!doctorId) throw ApiError.unprocessable('A requesting doctor is required');

  const uniqueIds = [...new Set(payload.testIds.map(String))];
  const tests = await LabTest.find({ _id: { $in: uniqueIds }, isActive: true });
  if (tests.length !== uniqueIds.length) {
    throw ApiError.unprocessable('One or more tests are unknown or inactive');
  }

  const lines = tests.map((t) => ({
    testId: t._id,
    code: t.code,
    name: t.name,
    price: t.price,
    unit: t.unit,
    normalMin: t.normalMin,
    normalMax: t.normalMax,
    normalRange: t.normalRange || formatRange(t.normalMin, t.normalMax, t.unit),
  }));
  const totalAmount = Math.round(lines.reduce((s, l) => s + l.price, 0) * 100) / 100;

  const order = await LabOrder.create({
    orderNumber: nextOrderNumber(),
    patientId: patient._id,
    doctorId,
    appointmentId: appointment?._id,
    tests: lines,
    totalAmount,
    priority: payload.priority || 'routine',
    clinicalNotes: payload.clinicalNotes,
  });

  logger.info(`Lab order ${order.orderNumber} created`);
  return LabOrder.findById(order._id).populate(POPULATE_ORDER);
}

async function listOrders(user, query) {
  rbac.assertCan(user, RESOURCES.LAB_ORDER, ACTIONS.READ);
  const filter = { ...rbac.ownershipFilter(user, RESOURCES.LAB_ORDER) };
  if (query.status) filter.status = query.status;
  if (query.priority) filter.priority = query.priority;
  if (query.patientId) {
    if (user.role === 'patient' && String(query.patientId) !== String(user.patientId)) {
      throw ApiError.forbidden('You can only view your own lab orders');
    }
    if (user.role === 'doctor') await assertCanOrderFor(user, query.patientId);
    filter.patientId = query.patientId;
  }
  return paginateQuery(LabOrder, filter, {
    query,
    sort: { createdAt: -1 },
    populate: POPULATE_ORDER,
  });
}

async function getOrder(user, id) {
  rbac.assertCan(user, RESOURCES.LAB_ORDER, ACTIONS.READ);
  const order = await LabOrder.findById(id).populate(POPULATE_ORDER);
  if (!order) throw ApiError.notFound('Lab order not found');
  if (rbac.scopeOf(user.role, RESOURCES.LAB_ORDER) === 'own') {
    rbac.assertOwnership(user, RESOURCES.LAB_ORDER, order);
  }
  return order;
}

async function updateStatus(user, id, payload) {
  rbac.assertCan(user, RESOURCES.LAB_ORDER, ACTIONS.UPDATE);
  const order = await LabOrder.findById(id);
  if (!order) throw ApiError.notFound('Lab order not found');

  try {
    assertTransition(order.status, payload.status);
  } catch (err) {
    if (err instanceof LabWorkflowError) throw ApiError.conflict(err.message, { code: err.code });
    throw err;
  }

  if (payload.status === 'completed') {
    const missing = order.tests.filter((t) => !t.resultValue);
    if (missing.length) {
      throw ApiError.unprocessable(
        `Enter results before completing. Missing: ${missing.map((t) => t.name).join(', ')}`
      );
    }
    order.completedAt = new Date();
    order.reportedBy = user.id;
  }
  if (payload.status === 'sample_collected') order.collectedAt = new Date();
  if (payload.status === 'cancelled') {
    order.cancelledAt = new Date();
    order.cancelReason = payload.reason || 'Cancelled';
  }

  order.status = payload.status;
  await order.save();
  return LabOrder.findById(order._id).populate(POPULATE_ORDER);
}

async function recordResults(user, id, payload) {
  rbac.assertCan(user, RESOURCES.LAB_ORDER, ACTIONS.UPDATE);
  const order = await LabOrder.findById(id);
  if (!order) throw ApiError.notFound('Lab order not found');
  if (order.status === 'completed' || order.status === 'cancelled') {
    throw ApiError.conflict(`Results cannot be edited on a ${order.status} order`);
  }
  if (order.status === 'ordered') {
    throw ApiError.conflict('Collect the sample before entering results');
  }

  for (const line of payload.results) {
    const item = order.tests.id(line.itemId);
    if (!item) throw ApiError.notFound(`Test line ${line.itemId} is not on this order`);
    item.resultValue = line.resultValue.trim();
    item.remarks = line.remarks;
    const auto = interpretResult(item.resultValue, { normalMin: item.normalMin, normalMax: item.normalMax });
    item.flag = line.flag && line.flag !== 'unspecified' ? line.flag : auto;
  }

  if (order.status === 'sample_collected') order.status = 'in_progress';
  await order.save();
  return LabOrder.findById(order._id).populate(POPULATE_ORDER);
}

async function summary(user) {
  rbac.assertCan(user, RESOURCES.LAB_ORDER, ACTIONS.READ);
  const match = rbac.ownershipFilter(user, RESOURCES.LAB_ORDER);
  const [byStatus, testCount] = await Promise.all([
    LabOrder.aggregate([{ $match: match }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    LabTest.countDocuments({ isActive: true }),
  ]);
  const counts = Object.fromEntries(byStatus.map((r) => [r._id, r.count]));
  return {
    testCount,
    ordered: counts.ordered || 0,
    sampleCollected: counts.sample_collected || 0,
    inProgress: counts.in_progress || 0,
    completed: counts.completed || 0,
    open: (counts.ordered || 0) + (counts.sample_collected || 0) + (counts.in_progress || 0),
  };
}

module.exports = {
  listTests,
  createTest,
  updateTest,
  deactivateTest,
  createOrder,
  listOrders,
  getOrder,
  updateStatus,
  recordResults,
  summary,
};
