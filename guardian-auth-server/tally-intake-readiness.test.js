'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  SIGNATURE_PRESERVATION_STATES,
  INTAKE_STATES,
  CONTRACT_EVIDENCE_RECORD_FIELDS,
  evaluateSignaturePreservation,
  classifySubmissionReplay,
  evaluateIntakeReadiness,
  transitionIntakeState
} = require('./tally-intake-readiness');

const goodSignature = () => ({
  status: 'PRESERVED', driveFileId: 'SYNTHETIC-DRIVE-FILE', mimeType: 'image/png',
  fileSha256: 'a'.repeat(64), verifiedSha256: 'A'.repeat(64),
  preservedAt: '2026-11-29T10:00:00+09:00', integrityVerificationStatus: 'VERIFIED'
});

const goodReadiness = overrides => ({
  sourceStatus: 'TARGET_MATCHED', schemaStatus: 'MATCHED', schemaVersion: 'PARASITE_53',
  requiredFieldsStatus: 'VALID', consentEvidenceStatus: 'VERIFIED', signaturePreservationStatus: 'PRESERVED',
  replayStatus: 'NEW', persistenceStatus: 'NOT_ATTEMPTED', ...overrides
});

test('contract evidence record declares source, consent, preservation and integrity fields', () => {
  for (const field of [
    'contractId', 'tallySubmissionId', 'submittedAt', 'submittedAtTimezone', 'contractVersion', 'clauseVersion',
    'requiredConsentEvidence', 'photoVideoConsentStatus', 'signaturePreservationStatus', 'driveFileId',
    'fileMimeType', 'fileSha256', 'preservedAt', 'integrityVerificationStatus'
  ]) assert.ok(CONTRACT_EVIDENCE_RECORD_FIELDS.includes(field));
});

test('signature reference alone remains REFERENCE_ONLY and never counts as preserved', () => {
  assert.ok(SIGNATURE_PRESERVATION_STATES.includes('REFERENCE_ONLY'));
  const result = evaluateSignaturePreservation({ status: 'REFERENCE_ONLY', referencePresent: true });
  assert.equal(result.status, 'REFERENCE_ONLY');
  assert.ok(result.issues.includes('ORIGINAL_NOT_PRESERVED'));
  assert.equal(result.externalActionPerformed, false);
});

test('Drive file ID alone cannot establish preservation', () => {
  const result = evaluateSignaturePreservation({ status: 'PRESERVED', driveFileId: 'SYNTHETIC-ID' });
  assert.equal(result.status, 'REVIEW_REQUIRED');
  assert.ok(result.issues.includes('FILE_SHA256_INVALID'));
  assert.ok(result.issues.includes('INTEGRITY_VERIFICATION_NOT_CONFIRMED'));
});

test('PRESERVED requires file ID, MIME, matching SHA-256 and offset-bearing preservation time', () => {
  const result = evaluateSignaturePreservation(goodSignature());
  assert.equal(result.status, 'PRESERVED');
  assert.deepEqual(result.issues, []);
  assert.equal(result.externalActionPerformed, false);
});

test('failed preservation and integrity mismatch remain separate non-retryable states', () => {
  assert.equal(evaluateSignaturePreservation({ status: 'PRESERVATION_FAILED' }).status, 'PRESERVATION_FAILED');
  const mismatch = evaluateSignaturePreservation({ ...goodSignature(), verifiedSha256: 'b'.repeat(64) });
  assert.equal(mismatch.status, 'INTEGRITY_FAILED');
  assert.ok(mismatch.issues.includes('SIGNATURE_INTEGRITY_MISMATCH'));
  assert.equal(mismatch.retryAllowed, false);
});

test('invalid MIME, malformed hash and missing zoned timestamp require review', () => {
  const result = evaluateSignaturePreservation({
    ...goodSignature(), mimeType: 'image', fileSha256: 'not-a-digest', preservedAt: '2026-11-29T10:00:00'
  });
  assert.equal(result.status, 'REVIEW_REQUIRED');
  assert.ok(result.issues.includes('FILE_MIME_TYPE_INVALID'));
  assert.ok(result.issues.includes('FILE_SHA256_INVALID'));
  assert.ok(result.issues.includes('PRESERVED_AT_INVALID'));
});

test('submission source plus exact submission ID and same fingerprint is an idempotent replay', () => {
  const fp = 'c'.repeat(64);
  const result = classifySubmissionReplay({
    sourceKey: 'SYNTHETIC_SOURCE', submissionId: 'SYNTHETIC_SUBMISSION', contentFingerprint: fp,
    existing: [{ sourceKey: 'SYNTHETIC_SOURCE', submissionId: 'SYNTHETIC_SUBMISSION', contentFingerprint: fp }]
  });
  assert.equal(result.status, 'IDEMPOTENT_REPLAY');
  assert.equal(result.keyScope, 'SOURCE_AND_SUBMISSION_ID');
  assert.equal(JSON.stringify(result).includes('SYNTHETIC_SUBMISSION'), false);
});

test('same submission key with changed content is a conflict; duplicate stored keys need review', () => {
  const prior = { sourceKey: 'SYNTHETIC_SOURCE', submissionId: 'SYNTHETIC_SUBMISSION', contentFingerprint: 'c'.repeat(64) };
  const changed = classifySubmissionReplay({ ...prior, contentFingerprint: 'd'.repeat(64), existing: [prior] });
  assert.equal(changed.status, 'CONFLICT');
  const duplicated = classifySubmissionReplay({ ...prior, existing: [prior, prior] });
  assert.equal(duplicated.status, 'NEEDS_REVIEW');
});

test('new exact source/submission key is NEW and invalid or unknown fingerprints fail closed', () => {
  assert.equal(classifySubmissionReplay({
    sourceKey: 'SYNTHETIC_SOURCE', submissionId: 'SYNTHETIC_SUBMISSION', contentFingerprint: 'c'.repeat(64), existing: []
  }).status, 'NEW');
  assert.equal(classifySubmissionReplay({ sourceKey: 'SYNTHETIC_SOURCE', submissionId: '', contentFingerprint: 'c'.repeat(64) }).status, 'BLOCKED');
});

test('both approved schema versions can produce review readiness but never operational activation', () => {
  for (const schemaVersion of ['LEGACY_51', 'PARASITE_53']) {
    const result = evaluateIntakeReadiness(goodReadiness({ schemaVersion }));
    assert.equal(result.status, 'READY_FOR_REVIEW');
    assert.equal(result.operationalActivationAllowed, false);
    assert.equal(result.persistencePerformed, false);
    assert.equal(result.duplicateCreationAllowed, false);
  }
});

test('unknown schema, unapproved source, consent gap, signature gap and replay conflict block intake', () => {
  const cases = [
    [{ schemaVersion: 'UNKNOWN', schemaStatus: 'UNKNOWN' }, 'SCHEMA_UNKNOWN'],
    [{ sourceStatus: 'UNAPPROVED_SPREADSHEET' }, 'SOURCE_NOT_APPROVED'],
    [{ consentEvidenceStatus: 'MEANING_UNVERIFIED' }, 'CONSENT_EVIDENCE_NOT_VERIFIED'],
    [{ signaturePreservationStatus: 'REFERENCE_ONLY' }, 'SIGNATURE_NOT_PRESERVED'],
    [{ replayStatus: 'CONFLICT' }, 'SUBMISSION_REPLAY_CONFLICT']
  ];
  for (const [overrides, expected] of cases) {
    const result = evaluateIntakeReadiness(goodReadiness(overrides));
    assert.equal(result.status, 'BLOCKED');
    assert.ok(result.blockers.includes(expected));
  }
});

test('pre-write failure can be revalidated; partial persistence requires manual review and no auto retry', () => {
  const beforeWrite = evaluateIntakeReadiness(goodReadiness({ persistenceStatus: 'FAILED_BEFORE_WRITE' }));
  assert.equal(beforeWrite.status, 'BLOCKED');
  assert.equal(beforeWrite.retryPolicy, 'REVALIDATE_BEFORE_RETRY');
  const partial = evaluateIntakeReadiness(goodReadiness({ persistenceStatus: 'PARTIAL' }));
  assert.equal(partial.status, 'NEEDS_REVIEW');
  assert.equal(partial.retryPolicy, 'NO_AUTOMATIC_RETRY');
  assert.equal(partial.duplicateCreationAllowed, false);
});

test('intake workflow exposes the required states and rejects invalid transitions', () => {
  assert.deepEqual(INTAKE_STATES, [
    'RECEIVED', 'VALIDATING', 'EVIDENCE_PENDING', 'READY_FOR_REVIEW', 'BLOCKED',
    'FAILED_RETRYABLE', 'FAILED_FINAL', 'COMPLETED'
  ]);
  assert.equal(transitionIntakeState('RECEIVED', 'VALIDATING').accepted, true);
  assert.deepEqual(transitionIntakeState('RECEIVED', 'COMPLETED'), {
    accepted: false, code: 'INTAKE_TRANSITION_NOT_ALLOWED', state: 'RECEIVED'
  });
});

test('review and completion require verified evidence, human approval and committed persistence', () => {
  assert.equal(transitionIntakeState('VALIDATING', 'READY_FOR_REVIEW').code, 'REVIEW_READINESS_GUARDS_UNMET');
  const ready = transitionIntakeState('EVIDENCE_PENDING', 'READY_FOR_REVIEW', {
    validationPassed: true, consentEvidenceVerified: true, signaturePreserved: true
  });
  assert.equal(ready.state, 'READY_FOR_REVIEW');
  assert.equal(transitionIntakeState('READY_FOR_REVIEW', 'COMPLETED').code, 'COMPLETION_GUARDS_UNMET');
  assert.equal(transitionIntakeState('READY_FOR_REVIEW', 'COMPLETED', {
    humanReviewApproved: true, persistenceCommitted: true, signaturePreserved: true
  }).state, 'COMPLETED');
});
