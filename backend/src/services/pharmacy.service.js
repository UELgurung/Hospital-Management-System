'use strict';

const Medicine = require('../models/Medicine');
const StockBatch = require('../models/StockBatch');
const Dispense = require('../models/Dispense');
const Prescription = require('../models/Prescription');
const Patient = require('../models/Patient');
const { ApiError } = require('../utils/apiResponse');
const { paginateQuery } = require('../utils/paginate');
const { allocateStock, StockError } = require('../utils/stockAllocator');
const rbac = require('./rbac.service');
const logger = require('../utils/logger');

const { RESOURCES, ACTIONS } = rbac;

const POPULATE_DISPENSE = [
  { path: 'patientId', populate: { path: 'userId', select: 'name email' } },
  { path: 'doctorId', populate: { path: 'userId', select: 'name' } },
  { path: 'dispensedBy', select: 'name' },
];

function expiryFromDateKey(dateKey) {
  // End of that UTC day — a batch dated today is still dispensable today.
  return new Date(`${dateKey}T23:59:59.999Z`);
}

async function stockMap(medicineIds, now = new Date()) {
  if (!medicineIds.length) return new Map();
  const soon = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  const rows = await StockBatch.aggregate([
    { $match: { medicineId: { $in: medicineIds } } },
    {
      $group: {
        _id: '$medicineId',
        onHand: {
          $sum: {
            $cond: [
              { $and: [{ $gt: ['$expiryDate', now] }, { $gt: ['$quantityRemaining', 0] }] },
              '$quantityRemaining',
              0,
            ],
          },
        },
        expiringSoon: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $gt: ['$expiryDate', now] },
                  { $lte: ['$expiryDate', soon] },
                  { $gt: ['$quantityRemaining', 0] },
                ],
              },
              '$quantityRemaining',
              0,
            ],
          },
        },
      },
    },
  ]);
  return new Map(rows.map((r) => [String(r._id), r]));
}

function withStock(medicine, stats) {
  const onHand = stats?.onHand || 0;
  const expiringSoon = stats?.expiringSoon || 0;
  return {
    ...medicine.toObject(),
    stockOnHand: onHand,
    expiringSoon,
    isLowStock: onHand <= medicine.reorderLevel,
  };
}

async function listMedicines(user, query) {
  rbac.assertCan(user, RESOURCES.MEDICINE, ACTIONS.READ);
  const filter = {};
  if (query.includeInactive !== 'true') filter.isActive = true;
  if (query.category) filter.category = query.category;
  if (query.search) {
    const rx = new RegExp(query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ name: rx }, { genericName: rx }, { manufacturer: rx }];
  }

  if (query.lowStock === 'true') {
    const all = await Medicine.find(filter).sort({ name: 1 });
    const stats = await stockMap(all.map((m) => m._id));
    const low = all.filter((m) => (stats.get(String(m._id))?.onHand || 0) <= m.reorderLevel);
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const start = (page - 1) * limit;
    const slice = low.slice(start, start + limit);
    return {
      items: slice.map((m) => withStock(m, stats.get(String(m._id)))),
      meta: {
        page,
        limit,
        total: low.length,
        totalPages: Math.max(1, Math.ceil(low.length / limit)),
        hasNext: start + limit < low.length,
        hasPrev: page > 1,
      },
    };
  }

  const { items, meta } = await paginateQuery(Medicine, filter, { query, sort: { name: 1 } });
  const stats = await stockMap(items.map((m) => m._id));
  return { items: items.map((m) => withStock(m, stats.get(String(m._id)))), meta };
}

async function createMedicine(user, payload) {
  rbac.assertCan(user, RESOURCES.MEDICINE, ACTIONS.CREATE);
  const medicine = await Medicine.create(payload);
  logger.info(`Medicine ${medicine._id} added to catalogue`);
  return withStock(medicine, null);
}

async function updateMedicine(user, id, payload) {
  rbac.assertCan(user, RESOURCES.MEDICINE, ACTIONS.UPDATE);
  const medicine = await Medicine.findById(id);
  if (!medicine) throw ApiError.notFound('Medicine not found');
  Object.assign(medicine, payload);
  await medicine.save();
  const stats = await stockMap([medicine._id]);
  return withStock(medicine, stats.get(String(medicine._id)));
}

async function deactivateMedicine(user, id) {
  rbac.assertCan(user, RESOURCES.MEDICINE, ACTIONS.DELETE);
  const medicine = await Medicine.findById(id);
  if (!medicine) throw ApiError.notFound('Medicine not found');
  medicine.isActive = false;
  await medicine.save();
  return { deactivated: true, medicine: withStock(medicine, (await stockMap([medicine._id])).get(String(medicine._id))) };
}

async function listBatches(user, medicineId) {
  rbac.assertCan(user, RESOURCES.STOCK, ACTIONS.READ);
  const medicine = await Medicine.findById(medicineId);
  if (!medicine) throw ApiError.notFound('Medicine not found');
  const batches = await StockBatch.find({ medicineId }).sort({ expiryDate: 1 });
  return batches;
}

async function receiveStock(user, medicineId, payload) {
  rbac.assertCan(user, RESOURCES.STOCK, ACTIONS.CREATE);
  const medicine = await Medicine.findById(medicineId);
  if (!medicine) throw ApiError.notFound('Medicine not found');
  if (!medicine.isActive) throw ApiError.conflict('Cannot receive stock for an inactive medicine');

  const expiryDate = expiryFromDateKey(payload.expiryDate);
  if (expiryDate.getTime() <= Date.now()) {
    throw ApiError.unprocessable('Expiry date must be in the future');
  }

  const batch = await StockBatch.create({
    medicineId,
    batchNumber: payload.batchNumber.trim(),
    quantityReceived: payload.quantity,
    quantityRemaining: payload.quantity,
    expiryDate,
    costPrice: payload.costPrice || 0,
    supplier: payload.supplier,
    receivedBy: user.id,
  });
  logger.info(`Stock batch ${batch.batchNumber} received for medicine ${medicineId}`);
  return batch;
}

async function summary(user) {
  rbac.assertCan(user, RESOURCES.MEDICINE, ACTIONS.READ);
  const medicines = await Medicine.find({ isActive: true });
  const stats = await stockMap(medicines.map((m) => m._id));
  let lowStock = 0;
  let expiringUnits = 0;
  let stockValue = 0;
  for (const med of medicines) {
    const s = stats.get(String(med._id));
    const onHand = s?.onHand || 0;
    if (onHand <= med.reorderLevel) lowStock += 1;
    expiringUnits += s?.expiringSoon || 0;
    stockValue += onHand * med.unitPrice;
  }
  const dispensesToday = await Dispense.countDocuments({
    status: 'dispensed',
    createdAt: { $gte: new Date(new Date().toISOString().slice(0, 10)) },
  });
  return {
    skuCount: medicines.length,
    lowStock,
    expiringUnits,
    stockValue: Math.round(stockValue * 100) / 100,
    dispensesToday,
  };
}

function nextDispenseNumber() {
  const day = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `RX-${day}-${rand}`;
}

async function listDispenses(user, query) {
  rbac.assertCan(user, RESOURCES.DISPENSE, ACTIONS.READ);
  const filter = { ...rbac.ownershipFilter(user, RESOURCES.DISPENSE) };
  if (query.status) filter.status = query.status;
  if (query.patientId) {
    if (user.role === 'patient' && String(query.patientId) !== String(user.patientId)) {
      throw ApiError.forbidden('You can only view your own dispenses');
    }
    filter.patientId = query.patientId;
  }
  return paginateQuery(Dispense, filter, {
    query,
    sort: { createdAt: -1 },
    populate: POPULATE_DISPENSE,
  });
}

async function dispense(user, payload) {
  rbac.assertCan(user, RESOURCES.DISPENSE, ACTIONS.CREATE);

  const patient = await Patient.findById(payload.patientId);
  if (!patient) throw ApiError.notFound('Patient not found');

  let prescription = null;
  if (payload.prescriptionId) {
    prescription = await Prescription.findById(payload.prescriptionId);
    if (!prescription) throw ApiError.notFound('Prescription not found');
    if (String(prescription.patientId) !== String(payload.patientId)) {
      throw ApiError.unprocessable('That prescription belongs to a different patient');
    }
    const already = await Dispense.exists({ prescriptionId: prescription._id, status: 'dispensed' });
    if (already) throw ApiError.conflict('This prescription has already been dispensed');
  }

  const seen = new Set();
  const lines = [];
  for (const item of payload.items) {
    if (seen.has(item.medicineId)) {
      throw ApiError.unprocessable('Each medicine can appear only once on a dispense');
    }
    seen.add(item.medicineId);

    const medicine = await Medicine.findById(item.medicineId);
    if (!medicine || !medicine.isActive) throw ApiError.notFound('Medicine not found or inactive');

    const batches = await StockBatch.find({
      medicineId: medicine._id,
      quantityRemaining: { $gt: 0 },
      expiryDate: { $gt: new Date() },
    }).sort({ expiryDate: 1, receivedAt: 1 });

    let allocations;
    try {
      allocations = allocateStock(batches, item.quantity);
    } catch (err) {
      if (err instanceof StockError) {
        throw ApiError.conflict(`${medicine.name} ${medicine.strength}: ${err.message}`, { code: err.code });
      }
      throw err;
    }

    const amount = Math.round(item.quantity * medicine.unitPrice * 100) / 100;
    lines.push({ medicine, quantity: item.quantity, allocations, amount });
  }

  const applied = [];
  try {
    for (const line of lines) {
      for (const alloc of line.allocations) {
        const updated = await StockBatch.findOneAndUpdate(
          { _id: alloc.batchId, quantityRemaining: { $gte: alloc.quantity } },
          { $inc: { quantityRemaining: -alloc.quantity } },
          { new: true }
        );
        if (!updated) {
          throw ApiError.conflict(
            `Stock for ${line.medicine.name} changed while dispensing. Try again.`,
            { code: 'STOCK_RACE' }
          );
        }
        applied.push(alloc);
      }
    }
  } catch (err) {
    for (const alloc of applied) {
      await StockBatch.updateOne({ _id: alloc.batchId }, { $inc: { quantityRemaining: alloc.quantity } });
    }
    throw err;
  }

  const totalAmount = Math.round(lines.reduce((s, l) => s + l.amount, 0) * 100) / 100;
  const record = await Dispense.create({
    dispenseNumber: nextDispenseNumber(),
    patientId: patient._id,
    doctorId: prescription?.doctorId,
    prescriptionId: prescription?._id,
    items: lines.map((l) => ({
      medicineId: l.medicine._id,
      name: l.medicine.name,
      strength: l.medicine.strength,
      quantity: l.quantity,
      unitPrice: l.medicine.unitPrice,
      amount: l.amount,
      allocations: l.allocations,
    })),
    totalAmount,
    notes: payload.notes,
    dispensedBy: user.id,
  });

  logger.info(`Dispense ${record.dispenseNumber} created`);
  return Dispense.findById(record._id).populate(POPULATE_DISPENSE);
}

async function cancelDispense(user, id, payload = {}) {
  rbac.assertCan(user, RESOURCES.DISPENSE, ACTIONS.CANCEL);
  const record = await Dispense.findById(id);
  if (!record) throw ApiError.notFound('Dispense not found');
  if (record.status === 'cancelled') throw ApiError.conflict('This dispense is already cancelled');

  for (const item of record.items) {
    for (const alloc of item.allocations) {
      await StockBatch.updateOne(
        { _id: alloc.batchId },
        { $inc: { quantityRemaining: alloc.quantity } }
      );
    }
  }

  record.status = 'cancelled';
  record.cancelledAt = new Date();
  record.cancelReason = payload.reason || 'Cancelled by pharmacy';
  await record.save();
  return Dispense.findById(record._id).populate(POPULATE_DISPENSE);
}

/**
 * Prescriptions that have not yet been filled. Doctors see their own;
 * admin sees the hospital queue.
 */
async function pendingPrescriptions(user, query) {
  rbac.assertCan(user, RESOURCES.PRESCRIPTION, ACTIONS.READ);
  const filled = await Dispense.distinct('prescriptionId', {
    status: 'dispensed',
    prescriptionId: { $ne: null },
  });
  const filter = {
    ...rbac.ownershipFilter(user, RESOURCES.PRESCRIPTION),
    _id: { $nin: filled },
  };
  return paginateQuery(Prescription, filter, {
    query,
    sort: { issuedAt: -1 },
    populate: [
      { path: 'patientId', populate: { path: 'userId', select: 'name' } },
      { path: 'doctorId', populate: { path: 'userId', select: 'name' } },
    ],
  });
}

module.exports = {
  listMedicines,
  createMedicine,
  updateMedicine,
  deactivateMedicine,
  listBatches,
  receiveStock,
  summary,
  listDispenses,
  dispense,
  cancelDispense,
  pendingPrescriptions,
};
