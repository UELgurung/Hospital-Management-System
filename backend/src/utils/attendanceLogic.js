'use strict';

const { combineDateAndTime, timeToMinutes } = require('./formatDate');

/** Minutes after shift start before a check-in counts as late. */
const GRACE_MINUTES = 15;
/** Worked time below this fraction of the shift is a half day. */
const HALF_DAY_FRACTION = 0.5;

/** Whole minutes between two instants (0 if either is missing or reversed). */
function workedMinutes(checkIn, checkOut) {
  if (!checkIn || !checkOut) return 0;
  const diff = new Date(checkOut).getTime() - new Date(checkIn).getTime();
  return diff > 0 ? Math.floor(diff / 60000) : 0;
}

/** 'present' or 'late', judged against the shift start on the attendance date. */
function statusForCheckIn(dateKey, checkIn, shiftStart, grace = GRACE_MINUTES) {
  const limit = combineDateAndTime(dateKey, shiftStart).getTime() + grace * 60000;
  return new Date(checkIn).getTime() > limit ? 'late' : 'present';
}

/** Applied on check-out: a short day is downgraded to half_day; others keep their status. */
function statusForCheckOut(currentStatus, minutes, shiftStart, shiftEnd) {
  if (currentStatus !== 'present' && currentStatus !== 'late') return currentStatus;
  const shiftLen = timeToMinutes(shiftEnd) - timeToMinutes(shiftStart);
  return minutes < shiftLen * HALF_DAY_FRACTION ? 'half_day' : currentStatus;
}

/**
 * Roll a list of attendance rows up into counts.
 * late and half_day count as attended (the person came in); attendanceRate is
 * attended days / (attended + absent), leave days excluded from the denominator.
 */
function summarize(records) {
  const s = { present: 0, late: 0, half_day: 0, absent: 0, on_leave: 0, totalMinutes: 0 };
  for (const r of records) {
    if (r.status in s) s[r.status] += 1;
    s.totalMinutes += r.workedMinutes || 0;
  }
  const attended = s.present + s.late + s.half_day;
  const denom = attended + s.absent;
  return { ...s, attended, attendanceRate: denom ? Math.round((attended / denom) * 1000) / 10 : null };
}

module.exports = { GRACE_MINUTES, workedMinutes, statusForCheckIn, statusForCheckOut, summarize };
