'use strict';

/**
 * First-expiry-first-out allocation.
 *
 * Only batches that still have quantity and have not expired are eligible.
 * Among those, the earliest expiry is consumed first; equal expiries break
 * on receivedAt so older receipts leave the shelf before newer ones.
 *
 * Pure: callers pass plain batch objects and apply the plan themselves.
 */

class StockError extends Error {
  constructor(message, code, extra = {}) {
    super(message);
    this.name = 'StockError';
    this.code = code;
    Object.assign(this, extra);
  }
}

function allocateStock(batches, quantity, now = new Date()) {
  const qty = Number(quantity);
  if (!Number.isInteger(qty) || qty < 1) {
    throw new StockError('Quantity must be a positive whole number', 'INVALID_QUANTITY');
  }

  const asOf = new Date(now).getTime();
  const usable = (batches || [])
    .filter((b) => Number(b.quantityRemaining) > 0 && new Date(b.expiryDate).getTime() > asOf)
    .slice()
    .sort((a, b) => {
      const byExpiry = new Date(a.expiryDate) - new Date(b.expiryDate);
      if (byExpiry !== 0) return byExpiry;
      return new Date(a.receivedAt || 0) - new Date(b.receivedAt || 0);
    });

  let remaining = qty;
  const allocations = [];

  for (const batch of usable) {
    if (remaining === 0) break;
    const take = Math.min(Number(batch.quantityRemaining), remaining);
    allocations.push({
      batchId: batch._id,
      batchNumber: batch.batchNumber,
      quantity: take,
      expiryDate: batch.expiryDate,
    });
    remaining -= take;
  }

  if (remaining > 0) {
    const available = qty - remaining;
    throw new StockError(
      `Insufficient non-expired stock (need ${qty}, available ${available})`,
      'INSUFFICIENT_STOCK',
      { requested: qty, available, shortBy: remaining }
    );
  }

  return allocations;
}

/** Units still usable: not expired and still on the shelf. */
function usableQuantity(batches, now = new Date()) {
  const asOf = new Date(now).getTime();
  return (batches || []).reduce((sum, b) => {
    if (Number(b.quantityRemaining) > 0 && new Date(b.expiryDate).getTime() > asOf) {
      return sum + Number(b.quantityRemaining);
    }
    return sum;
  }, 0);
}

module.exports = { allocateStock, usableQuantity, StockError };
