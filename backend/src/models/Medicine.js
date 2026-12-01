'use strict';

const mongoose = require('mongoose');

const MEDICINE_CATEGORIES = ['analgesic', 'antibiotic', 'antihypertensive', 'antidiabetic', 'vitamin', 'other'];
const MEDICINE_FORMS = ['tablet', 'capsule', 'syrup', 'injection', 'ointment', 'drops', 'other'];

const medicineSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 160 },
    genericName: { type: String, trim: true, maxlength: 160 },
    category: { type: String, enum: MEDICINE_CATEGORIES, default: 'other', index: true },
    /** e.g. "500mg" — part of the catalogue identity, not the prescribed dose. */
    strength: { type: String, required: true, trim: true, maxlength: 60 },
    form: { type: String, enum: MEDICINE_FORMS, default: 'tablet' },
    manufacturer: { type: String, trim: true, maxlength: 160 },
    unitPrice: { type: Number, required: true, min: 0 },
    /** Alert when usable (non-expired) units fall to this level or below. */
    reorderLevel: { type: Number, required: true, min: 0, default: 10 },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

medicineSchema.index({ name: 1, strength: 1 }, { unique: true });

module.exports = mongoose.model('Medicine', medicineSchema);
module.exports.MEDICINE_CATEGORIES = MEDICINE_CATEGORIES;
module.exports.MEDICINE_FORMS = MEDICINE_FORMS;
