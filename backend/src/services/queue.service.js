'use strict';

const QueueToken = require('../models/QueueToken');
const QueueCounter = require('../models/QueueCounter');
const Doctor = require('../models/Doctor');
const Patient = require('../models/Patient');
const Appointment = require('../models/Appointment');
const { ApiError } = require('../utils/apiResponse');
const { paginateQuery } = require('../utils/paginate');
const { toDateKey, startOfDay, endOfDay } = require('../utils/formatDate');
const logic = require('../utils/queueLogic');
const rbac = require('./rbac.service');
const notify = require('./notification.service');

const { RESOURCES, ACTIONS } = rbac;

const POPULATE = [
  { path: 'patientId', select: 'userId gender dob', populate: { path: 'userId', select: 'name phone' } },
  { path: 'doctorId', select: 'userId specialization departmentId', populate: { path: 'userId', select: 'name' } },
  { path: 'departmentId', select: 'name' },
];

const OPEN = logic.OPEN_STATUSES;

/* ------------------------------------------------------------------ *
 *  helpers
 * ------------------------------------------------------------------ */

async function nextSequence(doctorId, dateKey) {
  const counter = await QueueCounter.findOneAndUpdate(
    { key: `${doctorId}:${dateKey}` },
    { $inc: { seq: 1 } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  return counter.seq;
}

/**
 * Tokens left open from a previous day can never be served — numbers restart
 * daily. Close them lazily so they don't linger in "my tokens" or the counts.
 */
async function closeStaleTokens(now = new Date()) {
  await QueueToken.updateMany(
    { dateKey: { $lt: toDateKey(now) }, isOpen: true },
    { $set: { ...logic.statePatch('cancelled'), cancelledAt: now, notes: 'Auto-closed at end of day' } }
  );
}

async function loadToken(id) {
  const token = await QueueToken.findById(id);
  if (!token) throw ApiError.notFound('Token not found');
  return token;
}

async function populated(id) {
  return QueueToken.findById(id).populate(POPULATE);
}

/** Doctors act on their own queue, admins on any. */
function resolveDoctorId(user, requested) {
  if (user.role === 'doctor') {
    if (requested && String(requested) !== String(user.doctorId)) {
      throw ApiError.forbidden('You can only manage your own queue');
    }
    if (!user.doctorId) throw ApiError.forbidden('No doctor profile is linked to this account');
    return user.doctorId;
  }
  if (!requested) throw ApiError.badRequest('doctorId is required');
  return requested;
}

function assertStaffOrOwnDoctor(user, token) {
  rbac.assertAccess(user, RESOURCES.QUEUE_TOKEN, ACTIONS.UPDATE, token);
}

/**
 * Atomically move a token between states. The `status: from` guard means two
 * people clicking at once cannot both succeed.
 */
async function transition(token, to, extra = {}, { from = [token.status], inc } = {}) {
  if (!from.every((f) => logic.canTransition(f, to))) {
    throw ApiError.conflict(`A ${token.status.replace('_', ' ')} token cannot be moved to ${to.replace('_', ' ')}`, {
      code: 'INVALID_TRANSITION',
    });
  }
  const update = { $set: { ...logic.statePatch(to), ...extra } };
  if (inc) update.$inc = inc;

  let updated;
  try {
    updated = await QueueToken.findOneAndUpdate({ _id: token._id, status: { $in: from } }, update, { new: true });
  } catch (err) {
    if (err.code === 11000) {
      const keys = Object.keys(err.keyPattern || {});
      if (keys.includes('doctorId') && !keys.includes('patientId')) {
        throw ApiError.conflict('This doctor already has a patient on the desk — complete or skip them first', {
          code: 'DESK_OCCUPIED',
        });
      }
      throw ApiError.conflict('This patient already holds another open token with this doctor today', {
        code: 'TOKEN_EXISTS',
      });
    }
    throw err;
  }
  if (!updated) {
    throw ApiError.conflict('This token was just updated by someone else — refresh and try again', {
      code: 'STALE_TOKEN',
    });
  }
  return updated;
}

async function waitingFor(doctorId, dateKey) {
  return QueueToken.find({ doctorId, dateKey, status: 'waiting' }).lean();
}

async function statsFor(doctorId, dateKey) {
  const tokens = await QueueToken.find({ doctorId, dateKey }).lean();
  const waiting = tokens.filter((t) => t.status === 'waiting').sort(logic.compareTokens);
  const onDesk = tokens.filter((t) => logic.DESK_STATUSES.includes(t.status));
  const completed = tokens.filter((t) => t.status === 'completed');
  return {
    tokens,
    waiting,
    onDesk,
    completed,
    avgMinutes: logic.averageConsultMinutes(completed),
  };
}

/* ------------------------------------------------------------------ *
 *  issue
 * ------------------------------------------------------------------ */

async function issueToken(user, body, { now = new Date() } = {}) {
  rbac.assertCan(user, RESOURCES.QUEUE_TOKEN, ACTIONS.CREATE);

  const isPatient = user.role === 'patient';
  const patientId = isPatient ? user.patientId : body.patientId;
  if (!patientId) throw ApiError.badRequest('patientId is required');
  if (isPatient && body.patientId && String(body.patientId) !== String(user.patientId)) {
    throw ApiError.forbidden('You can only take a token for yourself');
  }

  const [patient, doctor] = await Promise.all([
    Patient.findById(patientId).select('_id'),
    Doctor.findById(body.doctorId).populate('departmentId', 'name'),
  ]);
  if (!patient) throw ApiError.notFound('Patient not found');
  if (!doctor) throw ApiError.notFound('Doctor not found');
  if (!doctor.isAcceptingPatients) {
    throw ApiError.conflict('This doctor is not currently accepting patients', { code: 'DOCTOR_UNAVAILABLE' });
  }

  const dateKey = toDateKey(now);
  await closeStaleTokens(now);
  const existing = await QueueToken.findOne({ patientId, doctorId: doctor._id, dateKey, isOpen: true });
  if (existing) {
    throw ApiError.conflict(`You already hold token ${existing.tokenLabel} with this doctor today`, {
      code: 'TOKEN_EXISTS',
    });
  }

  // Only staff may jump the queue.
  const priority = isPatient ? 'normal' : body.priority || 'normal';

  // Link to today's booked appointment with this doctor, if there is one.
  const appointment = await Appointment.findOne({
    patientId,
    doctorId: doctor._id,
    status: 'booked',
    dateTime: { $gte: startOfDay(now), $lte: endOfDay(now) },
  }).select('_id');

  const number = await nextSequence(doctor._id, dateKey);
  const prefix = logic.departmentPrefix(doctor.departmentId?.name);

  let token;
  try {
    token = await QueueToken.create({
      dateKey,
      tokenNumber: number,
      tokenLabel: logic.formatTokenLabel(prefix, number),
      patientId,
      doctorId: doctor._id,
      departmentId: doctor.departmentId?._id || doctor.departmentId,
      appointmentId: appointment?._id,
      priority,
      priorityRank: logic.rankFor(priority),
      source: appointment ? 'appointment' : isPatient ? 'self' : 'walk_in',
      reason: body.reason,
      status: 'waiting',
      isOpen: true,
      onDesk: false,
      queuedAt: now,
      issuedAt: now,
      issuedBy: user.id,
    });
  } catch (err) {
    if (err.code === 11000) {
      throw ApiError.conflict('You already hold an open token with this doctor today', { code: 'TOKEN_EXISTS' });
    }
    throw err;
  }

  const waiting = await waitingFor(doctor._id, dateKey);
  const { ahead } = logic.positionInQueue(token, waiting);
  notify.emitQueue('issued', token, { ahead }).catch(() => {});

  return withPosition(await populated(token._id));
}

/* ------------------------------------------------------------------ *
 *  reads
 * ------------------------------------------------------------------ */

/** Attach "ahead of you" + ETA to a populated token document. */
async function withPosition(doc) {
  const token = doc.toObject ? doc.toObject() : doc;
  const doctorId = token.doctorId?._id || token.doctorId;
  if (token.status === 'waiting') {
    const stats = await statsFor(doctorId, token.dateKey);
    Object.assign(
      token,
      logic.positionInQueue(token, stats.waiting, { onDesk: stats.onDesk.length > 0, avgMinutes: stats.avgMinutes })
    );
    token.nowServing = stats.onDesk[0]?.tokenLabel || null;
  }
  return token;
}

async function listTokens(user, query = {}) {
  rbac.assertCan(user, RESOURCES.QUEUE_TOKEN, ACTIONS.READ);

  const filter = { ...rbac.ownershipFilter(user, RESOURCES.QUEUE_TOKEN) };
  filter.dateKey = query.date || toDateKey(new Date());
  if (query.doctorId && user.role === 'admin') filter.doctorId = query.doctorId;
  if (query.departmentId) filter.departmentId = query.departmentId;
  if (query.status) filter.status = query.status;
  if (query.open === 'true') filter.status = { $in: OPEN };
  if (query.open === 'false') filter.status = { $nin: OPEN };

  return paginateQuery(QueueToken, filter, {
    query: { limit: 100, ...query },
    sort: { priorityRank: 1, queuedAt: 1, tokenNumber: 1 },
    populate: POPULATE,
  });
}

/** The patient's own open tokens for today, with live position + ETA. */
async function myTokens(user) {
  if (user.role !== 'patient') throw ApiError.forbidden('Only patients have personal tokens');
  await closeStaleTokens();
  const tokens = await QueueToken.find({
    patientId: user.patientId,
    $or: [{ dateKey: toDateKey(new Date()) }, { isOpen: true }],
  })
    .sort({ issuedAt: -1 })
    .limit(20)
    .populate(POPULATE);
  return Promise.all(tokens.map((t) => withPosition(t)));
}

/**
 * Waiting-room display: one row per doctor with who is being served and who
 * is next. Deliberately carries no patient names — only token labels — so it
 * is safe for every signed-in role to read.
 */
async function board(user, { date, departmentId } = {}) {
  rbac.assertCan(user, RESOURCES.QUEUE_TOKEN, ACTIONS.READ);
  const dateKey = date || toDateKey(new Date());
  await closeStaleTokens();

  const doctorFilter = { isAcceptingPatients: true };
  if (departmentId) doctorFilter.departmentId = departmentId;
  const [doctors, tokens] = await Promise.all([
    Doctor.find(doctorFilter).populate('userId', 'name').populate('departmentId', 'name').lean(),
    QueueToken.find({ dateKey, ...(departmentId ? { departmentId } : {}) }).lean(),
  ]);

  const byDoctor = new Map();
  for (const t of tokens) {
    const key = String(t.doctorId);
    if (!byDoctor.has(key)) byDoctor.set(key, []);
    byDoctor.get(key).push(t);
  }

  return doctors.map((d) => {
    const list = byDoctor.get(String(d._id)) || [];
    const waiting = list.filter((t) => t.status === 'waiting').sort(logic.compareTokens);
    const onDesk = list.find((t) => logic.DESK_STATUSES.includes(t.status));
    const completed = list.filter((t) => t.status === 'completed');
    const avgMinutes = logic.averageConsultMinutes(completed);
    return {
      doctorId: d._id,
      doctorName: d.userId?.name || 'Doctor',
      specialization: d.specialization,
      department: d.departmentId?.name,
      nowServing: onDesk ? { tokenLabel: onDesk.tokenLabel, status: onDesk.status, room: onDesk.room } : null,
      next: waiting.slice(0, 3).map((t) => ({ tokenLabel: t.tokenLabel, priority: t.priority })),
      waitingCount: waiting.length,
      completedCount: completed.length,
      skippedCount: list.filter((t) => t.status === 'skipped').length,
      averageConsultMinutes: avgMinutes,
      estimatedWaitMinutes: waiting.length * avgMinutes + (onDesk ? Math.ceil(avgMinutes / 2) : 0),
    };
  });
}

/* ------------------------------------------------------------------ *
 *  desk actions
 * ------------------------------------------------------------------ */

async function callNext(user, { doctorId: requested, room } = {}, { now = new Date() } = {}) {
  rbac.assertCan(user, RESOURCES.QUEUE_TOKEN, ACTIONS.UPDATE);
  const doctorId = resolveDoctorId(user, requested);
  const dateKey = toDateKey(now);

  let token;
  try {
    token = await QueueToken.findOneAndUpdate(
      { doctorId, dateKey, status: 'waiting' },
      {
        $set: { ...logic.statePatch('called'), calledAt: now, room },
        $inc: { callCount: 1 },
      },
      { sort: { priorityRank: 1, queuedAt: 1, tokenNumber: 1 }, new: true }
    );
  } catch (err) {
    if (err.code === 11000) {
      throw ApiError.conflict('A patient is already on the desk — complete or skip them first', {
        code: 'DESK_OCCUPIED',
      });
    }
    throw err;
  }
  if (!token) throw ApiError.notFound('No patients are waiting', { code: 'QUEUE_EMPTY' });

  notify.emitQueue('called', token).catch(() => {});
  return withPosition(await populated(token._id));
}

/** Call a specific waiting token (e.g. out of order for an urgent case). */
async function callToken(user, id, { room } = {}, { now = new Date() } = {}) {
  const token = await loadToken(id);
  assertStaffOrOwnDoctor(user, token);
  const updated = await transition(token, 'called', { calledAt: now, room }, { inc: { callCount: 1 } });
  notify.emitQueue('called', updated).catch(() => {});
  return withPosition(await populated(updated._id));
}

/** Call a patient again (they did not hear it). Stays in `called`. */
async function recall(user, id, { now = new Date() } = {}) {
  const token = await loadToken(id);
  assertStaffOrOwnDoctor(user, token);
  if (token.status !== 'called') {
    throw ApiError.conflict('Only a called token can be called again', { code: 'INVALID_TRANSITION' });
  }
  const updated = await QueueToken.findOneAndUpdate(
    { _id: token._id, status: 'called' },
    { $set: { calledAt: now }, $inc: { callCount: 1 } },
    { new: true }
  );
  if (!updated) throw ApiError.conflict('This token was just updated — refresh and try again', { code: 'STALE_TOKEN' });
  notify.emitQueue('called', updated).catch(() => {});
  return withPosition(await populated(updated._id));
}

async function start(user, id, { now = new Date() } = {}) {
  const token = await loadToken(id);
  assertStaffOrOwnDoctor(user, token);
  const updated = await transition(token, 'in_consultation', { startedAt: now });
  return withPosition(await populated(updated._id));
}

async function complete(user, id, { notes } = {}, { now = new Date() } = {}) {
  const token = await loadToken(id);
  assertStaffOrOwnDoctor(user, token);
  const extra = { completedAt: now };
  if (!token.startedAt) extra.startedAt = token.calledAt || now;
  if (notes) extra.notes = notes;
  const updated = await transition(token, 'completed', extra, { from: ['called', 'in_consultation'] });
  return withPosition(await populated(updated._id));
}

/** Patient did not show up when called. Frees the desk. */
async function skip(user, id, { notes } = {}, { now = new Date() } = {}) {
  const token = await loadToken(id);
  assertStaffOrOwnDoctor(user, token);
  const extra = { skippedAt: now };
  if (notes) extra.notes = notes;
  const updated = await transition(token, 'skipped', extra, { from: ['called'] });
  return withPosition(await populated(updated._id));
}

/** A skipped patient turned up late — they rejoin at the back of their priority band. */
async function requeue(user, id, { now = new Date() } = {}) {
  const token = await loadToken(id);
  assertStaffOrOwnDoctor(user, token);
  const updated = await transition(token, 'waiting', { queuedAt: now, calledAt: null, skippedAt: null, room: null });
  return withPosition(await populated(updated._id));
}

async function cancel(user, id, { notes } = {}, { now = new Date() } = {}) {
  const token = await loadToken(id);
  rbac.assertAccess(user, RESOURCES.QUEUE_TOKEN, ACTIONS.CANCEL, token);
  const extra = { cancelledAt: now };
  if (notes) extra.notes = notes;
  const updated = await transition(token, 'cancelled', extra, { from: ['waiting', 'called', 'skipped'] });
  return withPosition(await populated(updated._id));
}

module.exports = {
  issueToken,
  listTokens,
  myTokens,
  board,
  callNext,
  callToken,
  recall,
  start,
  complete,
  skip,
  requeue,
  cancel,
};
