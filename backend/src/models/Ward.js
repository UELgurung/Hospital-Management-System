'use strict';
const mongoose = require('mongoose');

const wardSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  code: { type: String, required: true, trim: true, uppercase: true, maxlength: 20 },
  type: { type: String, enum: ['general', 'icu', 'private', 'emergency', 'maternity', 'paediatric', 'other'], default: 'general' },
  floor: { type: String, trim: true, default: 'Ground floor', maxlength: 50 },
  description: { type: String, trim: true, maxlength: 500 },
  isActive: { type: Boolean, default: true },
}, { timestamps: true });

wardSchema.index({ code: 1 }, { unique: true });
wardSchema.index({ name: 1, floor: 1 }, { unique: true });

const Ward = mongoose.model('Ward', wardSchema);

/**
 * Older versions of the app (or a copy of the Department model) left a unique
 * `slug_1` index on the wards collection. Wards have no slug, so every new ward
 * is saved with slug = null and the 2nd insert fails with "duplicate slug".
 * Drop any such stale index; safe no-op when it does not exist.
 */
Ward.dropStaleIndexes = async function dropStaleIndexes() {
  try {
    const indexes = await Ward.collection.indexes();
    for (const idx of indexes) {
      if (idx.key && Object.prototype.hasOwnProperty.call(idx.key, 'slug')) {
        await Ward.collection.dropIndex(idx.name);
      }
    }
  } catch (err) {
    if (err.codeName !== 'NamespaceNotFound' && err.code !== 26) {
      // eslint-disable-next-line no-console
      console.warn(`Ward stale index cleanup failed: ${err.message}`);
    }
  }
};

module.exports = Ward;
