'use strict';

require('./setupEnv');
const test = require('node:test');
const assert = require('node:assert/strict');

const q = require('../src/utils/queueLogic');
const rbac = require('../src/services/rbac.service');
const { buildAudienceMessages, TYPES, priorityFor, inboxLink } = require('../src/services/notification.templates');
const { RESOURCES, ACTIONS } = rbac;

const t = (over) => ({ _id: String(Math.random()), status: 'waiting', priority: 'normal', priorityRank: 2, tokenNumber: 1, queuedAt: new Date('2026-01-01T09:00:00Z'), ...over });

test('emergency and priority tokens are served before normal ones', () => {
  const normal1 = t({ tokenNumber: 1 });
  const normal2 = t({ tokenNumber: 2 });
  const urgent = t({ tokenNumber: 3, priority: 'priority', priorityRank: 1, queuedAt: new Date('2026-01-01T09:30:00Z') });
  const emergency = t({ tokenNumber: 4, priority: 'emergency', priorityRank: 0, queuedAt: new Date('2026-01-01T09:45:00Z') });
  const order = [normal2, urgent, normal1, emergency].sort(q.compareTokens).map((x) => x.tokenNumber);
  assert.deepEqual(order, [4, 3, 1, 2]);
});

test('ties inside a priority band fall back to queue time, then token number', () => {
  const early = t({ tokenNumber: 9, queuedAt: new Date('2026-01-01T08:00:00Z') });
  const late = t({ tokenNumber: 2, queuedAt: new Date('2026-01-01T10:00:00Z') });
  assert.equal(q.compareTokens(early, late) < 0, true);
  const a = t({ tokenNumber: 1 });
  const b = t({ tokenNumber: 2 });
  assert.equal(q.compareTokens(a, b) < 0, true);
});

test('a re-queued token goes behind patients who were already waiting', () => {
  const requeued = t({ tokenNumber: 1, queuedAt: new Date('2026-01-01T11:00:00Z') });
  const waiting = t({ tokenNumber: 5, queuedAt: new Date('2026-01-01T09:30:00Z') });
  assert.deepEqual([requeued, waiting].sort(q.compareTokens).map((x) => x.tokenNumber), [5, 1]);
});

test('state machine only allows sensible moves', () => {
  assert.equal(q.canTransition('waiting', 'called'), true);
  assert.equal(q.canTransition('called', 'in_consultation'), true);
  assert.equal(q.canTransition('in_consultation', 'completed'), true);
  assert.equal(q.canTransition('called', 'skipped'), true);
  assert.equal(q.canTransition('skipped', 'waiting'), true);
  assert.equal(q.canTransition('waiting', 'completed'), false);
  assert.equal(q.canTransition('waiting', 'in_consultation'), false);
  assert.equal(q.canTransition('in_consultation', 'skipped'), false);
  assert.equal(q.canTransition('completed', 'waiting'), false);
  assert.equal(q.canTransition('cancelled', 'waiting'), false);
});

test('statePatch keeps the open/onDesk flags in sync with status', () => {
  assert.deepEqual(q.statePatch('waiting'), { status: 'waiting', isOpen: true, onDesk: false });
  assert.deepEqual(q.statePatch('called'), { status: 'called', isOpen: true, onDesk: true });
  assert.deepEqual(q.statePatch('in_consultation'), { status: 'in_consultation', isOpen: true, onDesk: true });
  assert.deepEqual(q.statePatch('skipped'), { status: 'skipped', isOpen: false, onDesk: false });
  assert.deepEqual(q.statePatch('completed'), { status: 'completed', isOpen: false, onDesk: false });
});

test('token labels use a department prefix and zero padded numbers', () => {
  assert.equal(q.departmentPrefix('Cardiology & Vascular'), 'CAR');
  assert.equal(q.departmentPrefix('ENT'), 'ENT');
  assert.equal(q.departmentPrefix(''), 'TKN');
  assert.equal(q.formatTokenLabel('CAR', 7), 'CAR-007');
  assert.equal(q.formatTokenLabel('CAR', 1234), 'CAR-1234');
});

test('average consult time comes from completed visits and is clamped', () => {
  const at = (m) => new Date(Date.UTC(2026, 0, 1, 9, m));
  assert.equal(q.averageConsultMinutes([]), q.DEFAULT_CONSULT_MINUTES);
  assert.equal(q.averageConsultMinutes([{ startedAt: at(0), completedAt: at(10) }, { startedAt: at(10), completedAt: at(30) }]), 15);
  assert.equal(q.averageConsultMinutes([{ startedAt: at(0), completedAt: at(0) }]), q.DEFAULT_CONSULT_MINUTES);
  assert.equal(q.averageConsultMinutes([{ startedAt: at(0), completedAt: new Date(at(0).getTime() + 5 * 3600000) }]), 60);
});

test('position and wait estimate count only waiting tokens ahead', () => {
  const a = t({ tokenNumber: 1 });
  const b = t({ tokenNumber: 2 });
  const c = t({ tokenNumber: 3 });
  const waiting = [a, b, c];
  assert.deepEqual(q.positionInQueue(a, waiting, { avgMinutes: 10 }), { ahead: 0, position: 1, estimatedWaitMinutes: 0 });
  assert.deepEqual(q.positionInQueue(c, waiting, { avgMinutes: 10 }), { ahead: 2, position: 3, estimatedWaitMinutes: 20 });
  // someone is currently on the desk: add half a consult
  assert.equal(q.positionInQueue(c, waiting, { avgMinutes: 10, onDesk: true }).estimatedWaitMinutes, 25);
  // an emergency token jumps ahead of c
  const e = t({ tokenNumber: 4, priority: 'emergency', priorityRank: 0 });
  assert.equal(q.positionInQueue(c, [...waiting, e], { avgMinutes: 10 }).ahead, 3);
  // not waiting -> no position
  assert.equal(q.positionInQueue({ ...a, status: 'called' }, waiting).position, null);
});

test('RBAC: patients take and cancel their own tokens but cannot run the desk', () => {
  assert.equal(rbac.can('patient', RESOURCES.QUEUE_TOKEN, ACTIONS.CREATE), true);
  assert.equal(rbac.can('patient', RESOURCES.QUEUE_TOKEN, ACTIONS.CANCEL), true);
  assert.equal(rbac.can('patient', RESOURCES.QUEUE_TOKEN, ACTIONS.UPDATE), false);
  assert.equal(rbac.can('doctor', RESOURCES.QUEUE_TOKEN, ACTIONS.UPDATE), true);
  assert.equal(rbac.can('doctor', RESOURCES.QUEUE_TOKEN, ACTIONS.CREATE), false);
  assert.equal(rbac.can('admin', RESOURCES.QUEUE_TOKEN, ACTIONS.UPDATE), true);
});

test('RBAC ownership: a doctor only touches their own queue, a patient only their tokens', () => {
  const token = { patientId: 'p1', doctorId: 'd1' };
  assert.equal(rbac.ownsResource({ role: 'doctor', doctorId: 'd1' }, RESOURCES.QUEUE_TOKEN, token), true);
  assert.equal(rbac.ownsResource({ role: 'doctor', doctorId: 'd2' }, RESOURCES.QUEUE_TOKEN, token), false);
  assert.equal(rbac.ownsResource({ role: 'patient', patientId: 'p1' }, RESOURCES.QUEUE_TOKEN, token), true);
  assert.equal(rbac.ownsResource({ role: 'patient', patientId: 'p2' }, RESOURCES.QUEUE_TOKEN, token), false);
  assert.equal(rbac.ownsResource({ role: 'admin' }, RESOURCES.QUEUE_TOKEN, token), true);
  assert.deepEqual(rbac.ownershipFilter({ role: 'doctor', doctorId: 'd1' }, RESOURCES.QUEUE_TOKEN), { doctorId: 'd1' });
  assert.deepEqual(rbac.ownershipFilter({ role: 'patient', patientId: 'p1' }, RESOURCES.QUEUE_TOKEN), { patientId: 'p1' });
  assert.deepEqual(rbac.ownershipFilter({ role: 'admin' }, RESOURCES.QUEUE_TOKEN), {});
});

test('queue notifications go to the patient only and the called alert is high priority', () => {
  const ctx = { patientName: 'Asha', doctorName: 'Rao', tokenLabel: 'CAR-007', room: 'Room 4', ahead: 2 };
  const called = buildAudienceMessages(TYPES.QUEUE_TOKEN_CALLED, ctx);
  assert.equal(called.length, 1);
  assert.equal(called[0].role, 'patient');
  assert.match(called[0].body, /CAR-007/);
  assert.match(called[0].body, /Room 4/);
  const issued = buildAudienceMessages(TYPES.QUEUE_TOKEN_ISSUED, ctx);
  assert.match(issued[0].body, /2 patient\(s\) ahead/);
  assert.equal(priorityFor(TYPES.QUEUE_TOKEN_CALLED), 'high');
  assert.equal(inboxLink('patient', 'queue'), '/patient/queue');
});
