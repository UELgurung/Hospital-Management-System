'use strict';

const mongoose = require('mongoose');
const { LAB_ORDER_STATUS, LAB_PRIORITIES, RESULT_FLAGS } = require('../utils/labResult');

const labOrderItemSchema = new mongoose.Schema(
  {
    testId: { type: mongoose.Schema.Types.ObjectId, ref: 'LabTest', required: true },
    code: { type: String, required: true },
    name: { type: String, required: true },
    price: { type: Number, required: true, min: 0 },
    unit: { type: String },
    normalMin: { type: Number },
    normalMax: { type: Number },
    normalRange: { type: String },
    resultValue: { type: String, trim: true, maxlength: 200 },
    flag: { type: String, enum: RESULT_FLAGS, default: 'unspecified' },
    remarks: { type: String, trim: true, maxlength: 500 },
  },
  { _id: true }
);

const labOrderSchema = new mongoose.Schema(
  {
    orderNumber: { type: String, required: true, unique: true, index: true },
    patientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
    doctorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Doctor', required: true, index: true },
    appointmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Appointment' },
    tests: {
      type: [labOrderItemSchema],
      validate: { validator: (t) => t.length > 0, message: 'A lab order needs at least one test' },
    },
    totalAmount: { type: Number, required: true, min: 0 },
    priority: { type: String, enum: LAB_PRIORITIES, default: 'routine', index: true },
    status: { type: String, enum: LAB_ORDER_STATUS, default: 'ordered', index: true },
    clinicalNotes: { type: String, trim: true, maxlength: 2000 },
    orderedAt: { type: Date, default: Date.now },
    collectedAt: { type: Date },
    completedAt: { type: Date },
    cancelledAt: { type: Date },
    cancelReason: { type: String, trim: true, maxlength: 500 },
    reportedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

module.exports = mongoose.model('LabOrder', labOrderSchema);
module.exports.LAB_ORDER_STATUS = LAB_ORDER_STATUS;
