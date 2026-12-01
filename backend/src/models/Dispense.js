'use strict';

const mongoose = require('mongoose');

const DISPENSE_STATUS = ['dispensed', 'cancelled'];

const allocationSchema = new mongoose.Schema(
  {
    batchId: { type: mongoose.Schema.Types.ObjectId, ref: 'StockBatch', required: true },
    batchNumber: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
    expiryDate: { type: Date, required: true },
  },
  { _id: false }
);

const dispenseItemSchema = new mongoose.Schema(
  {
    medicineId: { type: mongoose.Schema.Types.ObjectId, ref: 'Medicine', required: true },
    name: { type: String, required: true },
    strength: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
    unitPrice: { type: Number, required: true, min: 0 },
    amount: { type: Number, required: true, min: 0 },
    allocations: { type: [allocationSchema], default: [] },
  },
  { _id: false }
);

const dispenseSchema = new mongoose.Schema(
  {
    dispenseNumber: { type: String, required: true, unique: true, index: true },
    patientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
    /** Set when the sale is filled against a doctor's prescription. */
    doctorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Doctor', index: true },
    prescriptionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Prescription', index: true },
    items: {
      type: [dispenseItemSchema],
      validate: { validator: (items) => items.length > 0, message: 'A dispense needs at least one item' },
    },
    totalAmount: { type: Number, required: true, min: 0 },
    status: { type: String, enum: DISPENSE_STATUS, default: 'dispensed', index: true },
    notes: { type: String, trim: true, maxlength: 1000 },
    dispensedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    cancelledAt: { type: Date },
    cancelReason: { type: String, trim: true, maxlength: 500 },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

module.exports = mongoose.model('Dispense', dispenseSchema);
module.exports.DISPENSE_STATUS = DISPENSE_STATUS;
