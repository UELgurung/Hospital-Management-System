'use strict';

const mongoose = require('mongoose');

const LAB_CATEGORIES = ['hematology', 'biochemistry', 'microbiology', 'pathology', 'radiology', 'other'];
const SAMPLE_TYPES = ['blood', 'urine', 'swab', 'stool', 'imaging', 'other'];

const labTestSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 160 },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true, maxlength: 20 },
    category: { type: String, enum: LAB_CATEGORIES, default: 'other', index: true },
    sampleType: { type: String, enum: SAMPLE_TYPES, default: 'blood' },
    price: { type: Number, required: true, min: 0 },
    unit: { type: String, trim: true, maxlength: 40 },
    normalMin: { type: Number },
    normalMax: { type: Number },
    /** Free-text reference used when the result is not a single number. */
    normalRange: { type: String, trim: true, maxlength: 200 },
    turnaroundHours: { type: Number, min: 0, default: 24 },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('LabTest', labTestSchema);
module.exports.LAB_CATEGORIES = LAB_CATEGORIES;
module.exports.SAMPLE_TYPES = SAMPLE_TYPES;
