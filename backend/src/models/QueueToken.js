'use strict';

const mongoose = require('mongoose');

const TOKEN_STATUS = ['waiting', 'called', 'in_consultation', 'completed', 'skipped', 'cancelled'];
const TOKEN_PRIORITY = ['normal', 'priority', 'emergency'];
const TOKEN_SOURCE = ['walk_in', 'self', 'appointment'];

const queueTokenSchema = new mongoose.Schema(
  {
    /** UTC day the token belongs to (YYYY-MM-DD). Numbers restart every day. */
    dateKey: { type: String, required: true, index: true },
    tokenNumber: { type: Number, required: true, min: 1 },
    /** Human-friendly label shown on screens, e.g. "CAR-007". */
    tokenLabel: { type: String, required: true },

    patientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
    doctorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Doctor', required: true, index: true },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department' },
    appointmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Appointment' },

    priority: { type: String, enum: TOKEN_PRIORITY, default: 'normal' },
    /** 0 = emergency, 1 = priority, 2 = normal — stored so Mongo can sort on it. */
    priorityRank: { type: Number, default: 2, index: true },
    source: { type: String, enum: TOKEN_SOURCE, default: 'walk_in' },
    status: { type: String, enum: TOKEN_STATUS, default: 'waiting', index: true },

    /**
     * Denormalised flags that exist ONLY so we can build partial unique indexes
     * (equality-only partial filters work on every MongoDB version).
     *   isOpen — waiting / called / in_consultation
     *   onDesk — called / in_consultation (the doctor is occupied)
     */
    isOpen: { type: Boolean, default: true },
    onDesk: { type: Boolean, default: false },

    reason: { type: String, trim: true, maxlength: 500 },
    notes: { type: String, trim: true, maxlength: 1000 },
    /** Room / counter the patient is asked to go to when called. */
    room: { type: String, trim: true, maxlength: 40 },

    /** Queue position clock: issue time, reset when a skipped token is re-queued. */
    queuedAt: { type: Date, default: Date.now },
    issuedAt: { type: Date, default: Date.now },
    calledAt: { type: Date },
    startedAt: { type: Date },
    completedAt: { type: Date },
    skippedAt: { type: Date },
    cancelledAt: { type: Date },
    callCount: { type: Number, default: 0 },

    issuedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

/** Numbers are unique per doctor per day. */
queueTokenSchema.index({ doctorId: 1, dateKey: 1, tokenNumber: 1 }, { unique: true });

/** A patient can hold only one open token per doctor per day. */
queueTokenSchema.index(
  { patientId: 1, doctorId: 1, dateKey: 1 },
  { unique: true, partialFilterExpression: { isOpen: true } }
);

/** A doctor can only have one patient on the desk at a time (race-proof). */
queueTokenSchema.index(
  { doctorId: 1, dateKey: 1 },
  { unique: true, partialFilterExpression: { onDesk: true }, name: 'one_on_desk_per_doctor_day' }
);

/** Fast "who is next" lookup. */
queueTokenSchema.index({ doctorId: 1, dateKey: 1, status: 1, priorityRank: 1, queuedAt: 1 });

module.exports = mongoose.model('QueueToken', queueTokenSchema);
module.exports.TOKEN_STATUS = TOKEN_STATUS;
module.exports.TOKEN_PRIORITY = TOKEN_PRIORITY;
module.exports.TOKEN_SOURCE = TOKEN_SOURCE;
