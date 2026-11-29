'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  MAX_SUBMISSIONS,
  REQUIRED_EVIDENCE,
  evaluateDevelopmentRehearsalPreflight
} = require('./tally-development-rehearsal-preflight');

const allEvidence = () => Object.fromEntries(REQUIRED_EVIDENCE.map(key => [key, true]));

test('unverified form, sheet, production exclusion, notification or synthetic contact blocks before execution', () => {
  for (const missing of REQUIRED_EVIDENCE) {
    const evidence = allEvidence();
    evidence[missing] = false;
    const result = evaluateDevelopmentRehearsalPreflight({
      ...evidence, completedSubmissionCount: 0, plannedSubmissionCount: 1
    });
    assert.equal(result.status, 'BLOCKED', missing);
    assert.equal(result.automatedSubmissionAllowed, false);
    assert.equal(result.automatedDriveWriteAllowed, false);
    assert.equal(result.persistencePerformed, false);
  }
});

test('all documented safety evidence only yields readiness for a person, never automation', () => {
  const result = evaluateDevelopmentRehearsalPreflight({
    ...allEvidence(), completedSubmissionCount: 3, plannedSubmissionCount: 2
  });
  assert.equal(result.status, 'READY_FOR_MANUAL_EXECUTION');
  assert.equal(result.remainingSubmissionCapacity, 11);
  assert.equal(result.automatedSubmissionAllowed, false);
  assert.equal(result.automatedDriveWriteAllowed, false);
});

test('fourteen submission cap accounts for prior and planned submissions', () => {
  assert.equal(MAX_SUBMISSIONS, 14);
  const exactLimit = evaluateDevelopmentRehearsalPreflight({
    ...allEvidence(), completedSubmissionCount: 11, plannedSubmissionCount: 3
  });
  assert.equal(exactLimit.status, 'READY_FOR_MANUAL_EXECUTION');
  const overLimit = evaluateDevelopmentRehearsalPreflight({
    ...allEvidence(), completedSubmissionCount: 12, plannedSubmissionCount: 3
  });
  assert.equal(overLimit.status, 'BLOCKED');
  assert.ok(overLimit.blockers.includes('SUBMISSION_LIMIT_EXCEEDED'));
});

test('invalid counts and unknown evidence values fail closed', () => {
  const result = evaluateDevelopmentRehearsalPreflight({
    ...allEvidence(), notificationsDisabled: 'unknown', completedSubmissionCount: -1, plannedSubmissionCount: 1.5
  });
  assert.equal(result.status, 'BLOCKED');
  assert.ok(result.blockers.includes('EVIDENCE_NOT_CONFIRMED:notificationsDisabled'));
  assert.ok(result.blockers.includes('COMPLETED_SUBMISSION_COUNT_INVALID'));
  assert.ok(result.blockers.includes('PLANNED_SUBMISSION_COUNT_INVALID'));
});

test('no input identifier or contact values are echoed in diagnostic result', () => {
  const privateSynthetic = 'PRIVATE-SYNTHETIC-CONTACT-AND-SUBMISSION';
  const result = evaluateDevelopmentRehearsalPreflight({
    ...allEvidence(), completedSubmissionCount: 0, plannedSubmissionCount: 0,
    syntheticContact: privateSynthetic, submissionId: privateSynthetic
  });
  assert.equal(JSON.stringify(result).includes(privateSynthetic), false);
});
