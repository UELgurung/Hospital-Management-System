'use strict';

const mongoose = require('mongoose');

/**
 * One row per doctor per day. `seq` is bumped with an atomic $inc so two
 * patients taking a token at the same instant can never receive the same number.
 */
const queueCounterSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true }, // `${doctorId}:${YYYY-MM-DD}`
    seq: { type: Number, default: 0 },
  },
  { timestamps: true }
);

module.exports = mongoose.model('QueueCounter', queueCounterSchema);
