'use strict';
const mongoose = require('mongoose');

const transferEntrySchema = new mongoose.Schema({
  fromBedId: { type: mongoose.Schema.Types.ObjectId, ref: 'Bed', required: true },
  toBedId: { type: mongoose.Schema.Types.ObjectId, ref: 'Bed', required: true },
  reason: { type: String, trim: true, maxlength: 500 },
  transferredAt: { type: Date, default: Date.now },
}, { _id: false });

const admissionSchema = new mongoose.Schema({
  patientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
  doctorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Doctor', required: true, index: true },
  wardId: { type: mongoose.Schema.Types.ObjectId, ref: 'Ward', required: true, index: true },
  bedId: { type: mongoose.Schema.Types.ObjectId, ref: 'Bed', required: true, index: true },
  admissionDate: { type: Date, default: Date.now, required: true },
  dischargeDate: { type: Date, default: null },
  admissionReason: { type: String, required: true, trim: true, maxlength: 1000 },
  status: { type: String, enum: ['admitted', 'discharged', 'transferred'], default: 'admitted', index: true },
  dischargeNotes: { type: String, trim: true, maxlength: 1000 },
  admittedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  transferHistory: { type: [transferEntrySchema], default: [] },
}, { timestamps: true });

// Enforce one active admission per patient and one active admission per bed.
admissionSchema.index({ patientId: 1 }, { unique: true, partialFilterExpression: { status: 'admitted' } });
admissionSchema.index({ bedId: 1 }, { unique: true, partialFilterExpression: { status: 'admitted' } });
module.exports = mongoose.model('Admission', admissionSchema);
