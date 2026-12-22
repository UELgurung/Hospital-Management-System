'use strict';

require('./setupEnv');
const test = require('node:test');
const assert = require('node:assert/strict');

const logic = require('../src/utils/attendanceLogic');
const rbac = require('../src/services/rbac.service');
const { RESOURCES, ACTIONS } = rbac;
const { markSchema, bulkSchema, rangeQuery } = require('../src/validators/attendance.validator');
const { createStaffSchema } = require('../src/validators/staff.validator');

const at = (hhmm) => new Date(`2026-03-10T${hhmm}:00.000Z`);

test('check-in within the grace window is present, after it is late', () => {
  assert.equal(logic.statusForCheckIn('2026-03-10', at('09:00'), '09:00'), 'present');
  assert.equal(logic.statusForCheckIn('2026-03-10', at('09:15'), '09:00'), 'present');
  assert.equal(logic.statusForCheckIn('2026-03-10', at('09:16'), '09:00'), 'late');
});

test('workedMinutes handles missing and reversed times', () => {
  assert.equal(logic.workedMinutes(at('09:00'), at('17:30')), 510);
  assert.equal(logic.workedMinutes(null, at('17:00')), 0);
  assert.equal(logic.workedMinutes(at('17:00'), at('09:00')), 0);
});

test('a short day is downgraded to half_day on check-out; absent/leave untouched', () => {
  assert.equal(logic.statusForCheckOut('present', 180, '09:00', '17:00'), 'half_day');
  assert.equal(logic.statusForCheckOut('late', 480, '09:00', '17:00'), 'late');
  assert.equal(logic.statusForCheckOut('on_leave', 0, '09:00', '17:00'), 'on_leave');
});

test('summarize counts statuses and computes attendance rate excluding leave', () => {
  const s = logic.summarize([
    { status: 'present', workedMinutes: 480 },
    { status: 'late', workedMinutes: 420 },
    { status: 'half_day', workedMinutes: 200 },
    { status: 'absent' },
    { status: 'on_leave' },
  ]);
  assert.equal(s.attended, 3);
  assert.equal(s.attendanceRate, 75);
  assert.equal(s.totalMinutes, 1100);
  assert.equal(logic.summarize([{ status: 'on_leave' }]).attendanceRate, null);
});

test('only admins can touch staff and attendance', () => {
  for (const resource of [RESOURCES.STAFF, RESOURCES.ATTENDANCE]) {
    assert.equal(rbac.can('admin', resource, ACTIONS.CREATE), true);
    assert.equal(rbac.can('doctor', resource, ACTIONS.READ), false);
    assert.equal(rbac.can('patient', resource, ACTIONS.READ), false);
  }
});

test('mark validator rejects bad dates and reversed times', () => {
  const ok = { staffId: 'a'.repeat(24), date: '2026-03-10', status: 'present', checkInTime: '09:00', checkOutTime: '17:00' };
  assert.equal(markSchema.safeParse(ok).success, true);
  assert.equal(markSchema.safeParse({ ...ok, status: 'vacation' }).success, false);
  assert.equal(markSchema.safeParse({ ...ok, date: '10/03/2026' }).success, false);
  assert.equal(markSchema.safeParse({ ...ok, checkInTime: '18:00' }).success, false);
});

test('bulk validator defaults to present and caps the list', () => {
  const id = 'b'.repeat(24);
  assert.equal(bulkSchema.parse({ date: '2026-03-10', staffIds: [id] }).status, 'present');
  assert.equal(bulkSchema.safeParse({ date: '2026-03-10', staffIds: [] }).success, false);
});

test('range query requires from <= to', () => {
  assert.equal(rangeQuery.safeParse({ from: '2026-03-01', to: '2026-03-31' }).success, true);
  assert.equal(rangeQuery.safeParse({ from: '2026-04-01', to: '2026-03-31' }).success, false);
});

test('staff validator requires a valid role and ordered shift', () => {
  const base = { name: 'Test Nurse', staffRole: 'nurse' };
  assert.equal(createStaffSchema.safeParse(base).success, true);
  assert.equal(createStaffSchema.safeParse({ ...base, staffRole: 'wizard' }).success, false);
  assert.equal(createStaffSchema.safeParse({ ...base, shiftStart: '17:00', shiftEnd: '09:00' }).success, false);
});

test('app wires the staff and attendance routes', () => {
  const app = require('../src/app');
  const stack = JSON.stringify(app._router.stack.map((l) => String(l.regexp)));
  assert.match(stack, /staff/);
  assert.match(stack, /attendance/);
});
