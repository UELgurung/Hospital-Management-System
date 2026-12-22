'use strict';

const mongoose = require('mongoose');
const Staff = require('../models/Staff');
const Attendance = require('../models/Attendance');
const { ApiError } = require('../utils/apiResponse');
const { toDateKey, addDays, combineDateAndTime } = require('../utils/formatDate');
const logic = require('../utils/attendanceLogic');

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function loadStaff(staffId, { requireActive = false } = {}) {
  const staff = await Staff.findById(staffId);
  if (!staff) throw ApiError.notFound('Staff member not found');
  if (requireActive && !staff.isActive) throw ApiError.badRequest('Staff member is deactivated');
  return staff;
}

function assertNotFuture(date) {
  if (date > toDateKey(new Date())) throw ApiError.badRequest('Attendance cannot be recorded for a future date');
}

/** Every active staff member for a day, each with their record (or null). */
async function dailySheet({ date, staffRole, departmentId, search } = {}) {
  const day = date || toDateKey(new Date());
  const filter = { isActive: true };
  if (staffRole) filter.staffRole = staffRole;
  if (departmentId) filter.departmentId = departmentId;
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ name: rx }, { employeeCode: rx }];
  }

  const staff = await Staff.find(filter).sort({ name: 1 }).populate('departmentId', 'name').lean();
  const records = await Attendance.find({ date: day, staffId: { $in: staff.map((s) => s._id) } }).lean();
  const byStaff = new Map(records.map((r) => [String(r.staffId), r]));

  const rows = staff.map((s) => ({ staff: s, attendance: byStaff.get(String(s._id)) || null }));
  const totals = logic.summarize(records);
  totals.unmarked = rows.filter((r) => !r.attendance).length;
  totals.staffCount = rows.length;
  return { date: day, rows, totals };
}

/** Admin sets a day's record directly (create or correct). */
async function mark({ staffId, date, status, checkInTime, checkOutTime, notes }, user) {
  const staff = await loadStaff(staffId);
  assertNotFuture(date);

  const set = { status, markedBy: user.id };
  const unset = {};
  if (status === 'absent' || status === 'on_leave') {
    unset.checkIn = '';
    unset.checkOut = '';
    set.workedMinutes = 0;
  } else {
    const checkIn = checkInTime ? combineDateAndTime(date, checkInTime) : undefined;
    const checkOut = checkOutTime ? combineDateAndTime(date, checkOutTime) : undefined;
    if (checkIn) set.checkIn = checkIn; else unset.checkIn = '';
    if (checkOut) set.checkOut = checkOut; else unset.checkOut = '';
    set.workedMinutes = logic.workedMinutes(checkIn, checkOut);
  }
  if (notes !== undefined) set.notes = notes;

  const update = { $set: set };
  if (Object.keys(unset).length) update.$unset = unset;
  const record = await Attendance.findOneAndUpdate({ staffId: staff._id, date }, update, {
    upsert: true,
    new: true,
    runValidators: true,
    setDefaultsOnInsert: true,
  });
  return record;
}

/** Stamp "now" as check-in for today; late-ness is judged against the staff shift. */
async function checkIn(staffId, user) {
  const staff = await loadStaff(staffId, { requireActive: true });
  const now = new Date();
  const date = toDateKey(now);

  const existing = await Attendance.findOne({ staffId: staff._id, date });
  if (existing?.checkIn) throw ApiError.conflict('Already checked in today');
  if (existing?.status === 'on_leave') throw ApiError.conflict('Staff member is marked on leave today');

  const status = logic.statusForCheckIn(date, now, staff.shiftStart);
  return Attendance.findOneAndUpdate(
    { staffId: staff._id, date },
    { $set: { status, checkIn: now, workedMinutes: 0, markedBy: user.id } },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
  );
}

async function checkOut(staffId, user) {
  const staff = await loadStaff(staffId);
  const now = new Date();
  const date = toDateKey(now);

  const record = await Attendance.findOne({ staffId: staff._id, date });
  if (!record?.checkIn) throw ApiError.badRequest('Staff member has not checked in today');
  if (record.checkOut) throw ApiError.conflict('Already checked out today');

  record.checkOut = now;
  record.workedMinutes = logic.workedMinutes(record.checkIn, now);
  record.status = logic.statusForCheckOut(record.status, record.workedMinutes, staff.shiftStart, staff.shiftEnd);
  record.markedBy = user.id;
  await record.save();
  return record;
}

/** Mark many staff at once. Existing records are left untouched. */
async function bulkMark({ date, status, staffIds }, user) {
  assertNotFuture(date);
  const unique = [...new Set(staffIds)];
  const active = await Staff.find({ _id: { $in: unique }, isActive: true }).select('_id').lean();

  if (active.length) {
    const result = await Attendance.bulkWrite(
      active.map((s) => ({
        updateOne: {
          filter: { staffId: s._id, date },
          update: { $setOnInsert: { staffId: s._id, date, status, workedMinutes: 0, markedBy: user.id } },
          upsert: true,
        },
      }))
    );
    const createdCount = result.upsertedCount || 0;
    return { requested: unique.length, created: createdCount, skippedExisting: active.length - createdCount, skippedInvalid: unique.length - active.length };
  }
  return { requested: unique.length, created: 0, skippedExisting: 0, skippedInvalid: unique.length };
}

function defaultRange(from, to) {
  const end = to || toDateKey(new Date());
  const start = from || toDateKey(addDays(new Date(`${end}T00:00:00.000Z`), -29));
  if (start > end) throw ApiError.badRequest('from must not be after to');
  return { from: start, to: end };
}

async function history(staffId, { from, to }) {
  const staff = await Staff.findById(staffId).populate('departmentId', 'name').lean();
  if (!staff) throw ApiError.notFound('Staff member not found');
  const range = defaultRange(from, to);
  const records = await Attendance.find({
    staffId: staff._id,
    date: { $gte: range.from, $lte: range.to },
  }).sort({ date: -1 }).lean();
  return { staff, range, records, summary: logic.summarize(records) };
}

/** Per-staff roll-up over a date range, for the monthly report. */
async function summaryReport({ from, to }) {
  const staff = await Staff.find({ isActive: true }).sort({ name: 1 }).select('name employeeCode staffRole').lean();
  const records = await Attendance.find({ date: { $gte: from, $lte: to } }).lean();

  const grouped = new Map();
  for (const r of records) {
    const k = String(r.staffId);
    if (!grouped.has(k)) grouped.set(k, []);
    grouped.get(k).push(r);
  }
  return {
    range: { from, to },
    rows: staff.map((s) => ({ staff: s, summary: logic.summarize(grouped.get(String(s._id)) || []) })),
  };
}

async function remove(id) {
  if (!mongoose.isValidObjectId(id)) throw ApiError.badRequest('Invalid id');
  const record = await Attendance.findByIdAndDelete(id);
  if (!record) throw ApiError.notFound('Attendance record not found');
  return { deleted: true, id };
}

module.exports = { dailySheet, mark, checkIn, checkOut, bulkMark, history, summaryReport, remove, defaultRange };
