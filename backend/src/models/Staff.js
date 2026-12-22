'use strict';

const mongoose = require('mongoose');

const STAFF_ROLES = [
  'nurse',
  'receptionist',
  'lab_technician',
  'pharmacist',
  'ward_boy',
  'accountant',
  'security',
  'housekeeping',
  'other',
];

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Non-doctor hospital employees. Staff are a directory + attendance subject,
 * not an auth identity: they have no User document and cannot log in.
 * (Doctors keep their own Doctor/User profile.)
 */
const staffSchema = new mongoose.Schema(
  {
    employeeCode: { type: String, required: true, unique: true, trim: true, uppercase: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, trim: true, lowercase: true },
    phone: { type: String, trim: true },
    staffRole: { type: String, enum: STAFF_ROLES, required: true, index: true },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', index: true },
    /** Shift window as UTC "HH:mm" (same convention as doctor availability). */
    shiftStart: { type: String, default: '09:00', match: HHMM },
    shiftEnd: { type: String, default: '17:00', match: HHMM },
    joinedOn: { type: Date, default: Date.now },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

staffSchema.pre('validate', function () {
  if (this.shiftStart >= this.shiftEnd) {
    this.invalidate('shiftEnd', 'shiftEnd must be after shiftStart');
  }
});

staffSchema.statics.ROLES = STAFF_ROLES;

module.exports = mongoose.model('Staff', staffSchema);
module.exports.STAFF_ROLES = STAFF_ROLES;
