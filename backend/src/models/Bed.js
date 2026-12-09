'use strict';
const mongoose = require('mongoose');

const bedSchema = new mongoose.Schema({
  bedNumber: { type: String, required: true, trim: true, uppercase: true, maxlength: 30 },
  wardId: { type: mongoose.Schema.Types.ObjectId, ref: 'Ward', required: true, index: true },
  type: { type: String, enum: ['standard', 'icu', 'electric', 'paediatric', 'other'], default: 'standard' },
  status: { type: String, enum: ['available', 'occupied', 'maintenance'], default: 'available', index: true },
  notes: { type: String, trim: true, maxlength: 300 },
  isActive: { type: Boolean, default: true },
}, { timestamps: true });

bedSchema.index({ wardId: 1, bedNumber: 1 }, { unique: true, partialFilterExpression: { isActive: true } });
module.exports = mongoose.model('Bed', bedSchema);
