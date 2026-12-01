'use strict';

require('./setupEnv');
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  interpretResult,
  assertTransition,
  canTransition,
  formatRange,
  LabWorkflowError,
} = require('../src/utils/labResult');

test('numeric results are flagged against the reference interval', () => {
  const range = { normalMin: 70, normalMax: 99 };
  assert.equal(interpretResult('88', range), 'normal');
  assert.equal(interpretResult('69', range), 'low');
  assert.equal(interpretResult('110', range), 'high');
  assert.equal(interpretResult('Positive', range), 'unspecified');
  assert.equal(interpretResult('', range), 'unspecified');
});

test('lab orders only move forward, or to cancelled', () => {
  assert.equal(canTransition('ordered', 'sample_collected'), true);
  assert.equal(canTransition('ordered', 'completed'), false);
  assert.equal(canTransition('in_progress', 'completed'), true);
  assert.equal(canTransition('completed', 'cancelled'), false);
  assert.throws(() => assertTransition('sample_collected', 'ordered'), LabWorkflowError);
});

test('reference range text is built from the numeric bounds', () => {
  assert.equal(formatRange(70, 99, 'mg/dL'), '70–99 mg/dL');
  assert.equal(formatRange(null, 200, 'mg/dL'), '≤ 200 mg/dL');
});
