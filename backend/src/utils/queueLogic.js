'use strict';

/**
 * Pure queue rules — no database, so they are unit-tested directly.
 */

const PRIORITY_RANK = { emergency: 0, priority: 1, normal: 2 };
const DEFAULT_CONSULT_MINUTES = 10;

/** What each status may move to. */
const TRANSITIONS = {
  waiting: ['called', 'cancelled'],
  called: ['in_consultation', 'skipped', 'cancelled', 'completed'],
  in_consultation: ['completed'],
  skipped: ['waiting', 'cancelled'],
  completed: [],
  cancelled: [],
};

const OPEN_STATUSES = ['waiting', 'called', 'in_consultation'];
const DESK_STATUSES = ['called', 'in_consultation'];

function canTransition(from, to) {
  return Boolean(TRANSITIONS[from] && TRANSITIONS[from].includes(to));
}

function rankFor(priority) {
  return PRIORITY_RANK[priority] ?? PRIORITY_RANK.normal;
}

/** Mongo update fragment that keeps status + the helper flags in sync. */
function statePatch(status) {
  return {
    status,
    isOpen: OPEN_STATUSES.includes(status),
    onDesk: DESK_STATUSES.includes(status),
  };
}

/** Emergency first, then priority, then normal; ties by queue time, then number. */
function compareTokens(a, b) {
  const ra = a.priorityRank ?? rankFor(a.priority);
  const rb = b.priorityRank ?? rankFor(b.priority);
  if (ra !== rb) return ra - rb;
  const ta = new Date(a.queuedAt || a.issuedAt || 0).getTime();
  const tb = new Date(b.queuedAt || b.issuedAt || 0).getTime();
  if (ta !== tb) return ta - tb;
  return (a.tokenNumber || 0) - (b.tokenNumber || 0);
}

/** "Cardiology & Vascular" -> "CAR". Falls back to "TKN". */
function departmentPrefix(name) {
  const letters = String(name || '').replace(/[^a-zA-Z]/g, '').toUpperCase();
  return letters.slice(0, 3) || 'TKN';
}

function formatTokenLabel(prefix, number) {
  return `${prefix}-${String(number).padStart(3, '0')}`;
}

/** Average of completed consults (startedAt -> completedAt), clamped to something sane. */
function averageConsultMinutes(tokens = [], fallback = DEFAULT_CONSULT_MINUTES) {
  const durations = tokens
    .filter((t) => t.startedAt && t.completedAt)
    .map((t) => (new Date(t.completedAt) - new Date(t.startedAt)) / 60000)
    .filter((m) => Number.isFinite(m) && m > 0);
  if (!durations.length) return fallback;
  const avg = durations.reduce((s, m) => s + m, 0) / durations.length;
  return Math.min(60, Math.max(2, Math.round(avg)));
}

/**
 * How many waiting tokens are ahead of `token`, and a rough wait estimate.
 * `waiting` is every waiting token for the same doctor/day.
 */
function positionInQueue(token, waiting = [], { onDesk = false, avgMinutes = DEFAULT_CONSULT_MINUTES } = {}) {
  if (token.status !== 'waiting') return { ahead: 0, position: null, estimatedWaitMinutes: 0 };
  const ahead = waiting.filter((t) => String(t._id) !== String(token._id) && compareTokens(t, token) < 0).length;
  const estimatedWaitMinutes = ahead * avgMinutes + (onDesk ? Math.ceil(avgMinutes / 2) : 0);
  return { ahead, position: ahead + 1, estimatedWaitMinutes };
}

module.exports = {
  PRIORITY_RANK,
  DEFAULT_CONSULT_MINUTES,
  TRANSITIONS,
  OPEN_STATUSES,
  DESK_STATUSES,
  canTransition,
  rankFor,
  statePatch,
  compareTokens,
  departmentPrefix,
  formatTokenLabel,
  averageConsultMinutes,
  positionInQueue,
};
