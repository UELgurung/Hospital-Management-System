'use strict';

const mongoose = require('mongoose');

const ATTENDANCE_STATUSES = ['present', 'late', 'half_day', 'absent', 'on_leave'];

/**
 * One row per staff member per UTC calendar day.
 * `date` is a "YYYY-MM-DD" key (not a Date) so "which day" never depends on
 * the server's timezone; the unique index makes marking idempotent.
 */
const attendanceSchema = new mongoose.Schema(
  {
    staffId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true, index: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/, index: true },
    status: { type: String, enum: ATTENDANCE_STATUSES, required: true },
    checkIn: { type: Date },
    checkOut: { type: Date },
    workedMinutes: { type: Number, min: 0, default: 0 },
    notes: { type: String, maxlength: 500 },
    markedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

attendanceSchema.index({ staffId: 1, date: 1 }, { unique: true });

attendanceSchema.pre('validate', function () {
  if (this.checkIn && this.checkOut && this.checkOut <= this.checkIn) {
    this.invalidate('checkOut', 'checkOut must be after checkIn');
  }
});

attendanceSchema.statics.STATUSES = ATTENDANCE_STATUSES;

module.exports = mongoose.model('Attendance', attendanceSchema);
module.exports.ATTENDANCE_STATUSES = ATTENDANCE_STATUSES;
