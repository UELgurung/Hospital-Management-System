'use strict';

/**
 * Lab order status machine and numeric result flags.
 * Kept pure so the workflow can be tested without a database.
 */

const LAB_ORDER_STATUS = ['ordered', 'sample_collected', 'in_progress', 'completed', 'cancelled'];
const LAB_PRIORITIES = ['routine', 'urgent', 'stat'];
const RESULT_FLAGS = ['normal', 'low', 'high', 'critical', 'unspecified'];

const TRANSITIONS = {
  ordered: ['sample_collected', 'cancelled'],
  sample_collected: ['in_progress', 'cancelled'],
  in_progress: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
};

class LabWorkflowError extends Error {
  constructor(message, code) {
    super(message);
    this.name = 'LabWorkflowError';
    this.code = code;
  }
}

function canTransition(from, to) {
  return Boolean(TRANSITIONS[from]?.includes(to));
}

function assertTransition(from, to) {
  if (!canTransition(from, to)) {
    throw new LabWorkflowError(
      `Cannot move a lab order from "${from}" to "${to}"`,
      'INVALID_STATUS'
    );
  }
}

/**
 * Compare a numeric result with the test's reference interval.
 * Non-numeric values (e.g. "Positive") stay unspecified — the reporter sets the flag.
 */
function interpretResult(value, { normalMin, normalMax } = {}) {
  if (value === undefined || value === null || String(value).trim() === '') return 'unspecified';
  const n = Number(String(value).trim());
  const hasMin = normalMin !== undefined && normalMin !== null && normalMin !== '';
  const hasMax = normalMax !== undefined && normalMax !== null && normalMax !== '';
  if (!Number.isFinite(n) || (!hasMin && !hasMax)) return 'unspecified';

  const min = hasMin ? Number(normalMin) : null;
  const max = hasMax ? Number(normalMax) : null;
  if (min !== null && n < min) return 'low';
  if (max !== null && n > max) return 'high';
  return 'normal';
}

function formatRange(normalMin, normalMax, unit) {
  const hasMin = normalMin !== undefined && normalMin !== null && normalMin !== '';
  const hasMax = normalMax !== undefined && normalMax !== null && normalMax !== '';
  let range = '';
  if (hasMin && hasMax) range = `${normalMin}–${normalMax}`;
  else if (hasMin) range = `≥ ${normalMin}`;
  else if (hasMax) range = `≤ ${normalMax}`;
  if (!range) return '';
  return unit ? `${range} ${unit}` : range;
}

module.exports = {
  LAB_ORDER_STATUS,
  LAB_PRIORITIES,
  RESULT_FLAGS,
  TRANSITIONS,
  canTransition,
  assertTransition,
  interpretResult,
  formatRange,
  LabWorkflowError,
};
