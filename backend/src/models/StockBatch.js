'use strict';

const mongoose = require('mongoose');

const stockBatchSchema = new mongoose.Schema(
  {
    medicineId: { type: mongoose.Schema.Types.ObjectId, ref: 'Medicine', required: true, index: true },
    batchNumber: { type: String, required: true, trim: true, maxlength: 60 },
    quantityReceived: { type: Number, required: true, min: 1 },
    quantityRemaining: { type: Number, required: true, min: 0 },
    expiryDate: { type: Date, required: true, index: true },
    costPrice: { type: Number, min: 0, default: 0 },
    supplier: { type: String, trim: true, maxlength: 160 },
    receivedAt: { type: Date, default: Date.now },
    receivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

stockBatchSchema.index({ medicineId: 1, batchNumber: 1 }, { unique: true });

module.exports = mongoose.model('StockBatch', stockBatchSchema);
