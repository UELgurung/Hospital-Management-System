'use strict';

require('./setupEnv');
const test = require('node:test');
const assert = require('node:assert/strict');
const { allocateStock, usableQuantity, StockError } = require('../src/utils/stockAllocator');

const now = new Date('2026-06-01T00:00:00.000Z');

function batch(id, expiry, qty, receivedAt) {
  return { _id: id, batchNumber: id, expiryDate: expiry, quantityRemaining: qty, receivedAt };
}

test('FEFO consumes the earliest non-expired batch first', () => {
  const plan = allocateStock([
    batch('later', '2027-01-01', 10, '2026-01-01'),
    batch('sooner', '2026-07-01', 4, '2026-02-01'),
    batch('expired', '2026-05-01', 50, '2025-01-01'),
  ], 6, now);

  assert.deepEqual(plan.map((p) => [p.batchId, p.quantity]), [
    ['sooner', 4],
    ['later', 2],
  ]);
});

test('equal expiry dates break on receivedAt', () => {
  const plan = allocateStock([
    batch('newer', '2026-08-01', 5, '2026-03-01'),
    batch('older', '2026-08-01', 5, '2026-01-01'),
  ], 3, now);
  assert.equal(plan[0].batchId, 'older');
  assert.equal(plan[0].quantity, 3);
});

test('short stock is rejected and nothing is partially planned', () => {
  assert.throws(
    () => allocateStock([batch('a', '2026-08-01', 2, '2026-01-01')], 5, now),
    (err) => err instanceof StockError && err.code === 'INSUFFICIENT_STOCK' && err.shortBy === 3
  );
});

test('expired stock does not count as usable', () => {
  assert.equal(usableQuantity([
    batch('ok', '2026-08-01', 5, '2026-01-01'),
    batch('old', '2026-01-01', 9, '2025-01-01'),
  ], now), 5);
});
