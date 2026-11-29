'use strict';

// Pure contracts only: this module has no Drive, Tally, Sheets, or persistence adapter.
const SIGNATURE_PRESERVATION_STATES = Object.freeze([
  'NOT_REQUESTED', 'REFERENCE_ONLY', 'PENDING_PRESERVATION', 'PRESERVED',
  'PRESERVATION_FAILED', 'INTEGRITY_FAILED', 'REVIEW_REQUIRED'
]);

const INTAKE_STATES = Object.freeze([
  'RECEIVED', 'VALIDATING', 'EVIDENCE_PENDING', 'READY_FOR_REVIEW', 'BLOCKED',
  'FAILED_RETRYABLE', 'FAILED_FINAL', 'COMPLETED'
]);

const INTAKE_TRANSITIONS = Object.freeze({
  RECEIVED: Object.freeze(['VALIDATING', 'BLOCKED', 'FAILED_RETRYABLE']),
  VALIDATING: Object.freeze(['EVIDENCE_PENDING', 'READY_FOR_REVIEW', 'BLOCKED', 'FAILED_RETRYABLE', 'FAILED_FINAL']),
  EVIDENCE_PENDING: Object.freeze(['VALIDATING', 'READY_FOR_REVIEW', 'BLOCKED', 'FAILED_RETRYABLE', 'FAILED_FINAL']),
  READY_FOR_REVIEW: Object.freeze(['COMPLETED', 'BLOCKED']),
  BLOCKED: Object.freeze(['VALIDATING', 'FAILED_FINAL']),
  FAILED_RETRYABLE: Object.freeze(['VALIDATING', 'FAILED_FINAL']),
  FAILED_FINAL: Object.freeze([]),
  COMPLETED: Object.freeze([])
});

const CONTRACT_EVIDENCE_RECORD_FIELDS = Object.freeze([
  'contractId', 'tallySubmissionId', 'submittedAt', 'submittedAtTimezone',
  'contractVersion', 'clauseVersion', 'requiredConsentEvidence', 'photoVideoConsentStatus',
  'signaturePreservationStatus', 'driveFileId', 'fileMimeType', 'fileSha256',
  'preservedAt', 'integrityVerificationStatus'
]);

function nonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function validTimestampWithOffset(value) {
  return nonEmptyString(value) && /(?:Z|[+-]\d{2}:\d{2})$/.test(value) && !Number.isNaN(Date.parse(value));
}

function validSha256(value) {
  return typeof value === 'string' && /^[a-f\d]{64}$/i.test(value);
}

function evaluateSignaturePreservation(evidence = {}) {
  const requestedState = SIGNATURE_PRESERVATION_STATES.includes(evidence.status)
    ? evidence.status : 'REVIEW_REQUIRED';
  const issues = [];

  if (requestedState === 'NOT_REQUESTED') {
    return Object.freeze({ status: requestedState, issues: Object.freeze([]), retryAllowed: false, externalActionPerformed: false });
  }
  if (requestedState === 'REFERENCE_ONLY') {
    return Object.freeze({
      status: requestedState,
      issues: Object.freeze(evidence.referencePresent === true ? ['ORIGINAL_NOT_PRESERVED'] : ['SIGNATURE_REFERENCE_MISSING']),
      retryAllowed: false, externalActionPerformed: false
    });
  }
  if (requestedState === 'PRESERVATION_FAILED') {
    return Object.freeze({ status: requestedState, issues: Object.freeze(['PRESERVATION_FAILURE_REQUIRES_REVIEW']), retryAllowed: false, externalActionPerformed: false });
  }
  if (requestedState === 'INTEGRITY_FAILED' || evidence.integrityVerificationStatus === 'MISMATCH') {
    return Object.freeze({ status: 'INTEGRITY_FAILED', issues: Object.freeze(['SIGNATURE_INTEGRITY_MISMATCH']), retryAllowed: false, externalActionPerformed: false });
  }
  if (requestedState === 'REVIEW_REQUIRED') {
    return Object.freeze({ status: requestedState, issues: Object.freeze(['SIGNATURE_PRESERVATION_REVIEW_REQUIRED']), retryAllowed: false, externalActionPerformed: false });
  }
  if (requestedState === 'PENDING_PRESERVATION') {
    return Object.freeze({ status: requestedState, issues: Object.freeze(['SIGNATURE_PRESERVATION_PENDING']), retryAllowed: false, externalActionPerformed: false });
  }

  if (!nonEmptyString(evidence.driveFileId)) issues.push('DRIVE_FILE_ID_MISSING');
  if (!nonEmptyString(evidence.mimeType) || !/^[\w.+-]+\/[\w.+-]+$/.test(evidence.mimeType)) issues.push('FILE_MIME_TYPE_INVALID');
  if (!validSha256(evidence.fileSha256)) issues.push('FILE_SHA256_INVALID');
  if (!validSha256(evidence.verifiedSha256)) issues.push('VERIFIED_SHA256_INVALID');
  if (validSha256(evidence.fileSha256) && validSha256(evidence.verifiedSha256) &&
      evidence.fileSha256.toLowerCase() !== evidence.verifiedSha256.toLowerCase()) issues.push('SIGNATURE_INTEGRITY_MISMATCH');
  if (!validTimestampWithOffset(evidence.preservedAt)) issues.push('PRESERVED_AT_INVALID');
  if (evidence.integrityVerificationStatus !== 'VERIFIED') issues.push('INTEGRITY_VERIFICATION_NOT_CONFIRMED');

  if (issues.includes('SIGNATURE_INTEGRITY_MISMATCH')) {
    return Object.freeze({ status: 'INTEGRITY_FAILED', issues: Object.freeze(issues), retryAllowed: false, externalActionPerformed: false });
  }
  if (issues.length) {
    return Object.freeze({ status: 'REVIEW_REQUIRED', issues: Object.freeze(issues), retryAllowed: false, externalActionPerformed: false });
  }
  return Object.freeze({ status: 'PRESERVED', issues: Object.freeze([]), retryAllowed: false, externalActionPerformed: false });
}

function classifySubmissionReplay({ sourceKey, submissionId, contentFingerprint, existing = [] } = {}) {
  if (!nonEmptyString(sourceKey) || !nonEmptyString(submissionId) || !validSha256(contentFingerprint) || !Array.isArray(existing)) {
    return Object.freeze({ status: 'BLOCKED', code: 'SUBMISSION_IDEMPOTENCY_INPUT_INVALID', keyScope: 'SOURCE_AND_SUBMISSION_ID' });
  }
  const matches = existing.filter(item => item && item.sourceKey === sourceKey && item.submissionId === submissionId);
  if (matches.length > 1) return Object.freeze({ status: 'NEEDS_REVIEW', code: 'DUPLICATE_EXISTING_SUBMISSION', keyScope: 'SOURCE_AND_SUBMISSION_ID' });
  if (!matches.length) return Object.freeze({ status: 'NEW', code: null, keyScope: 'SOURCE_AND_SUBMISSION_ID' });
  if (!validSha256(matches[0].contentFingerprint)) {
    return Object.freeze({ status: 'NEEDS_REVIEW', code: 'EXISTING_FINGERPRINT_UNAVAILABLE', keyScope: 'SOURCE_AND_SUBMISSION_ID' });
  }
  return matches[0].contentFingerprint.toLowerCase() === contentFingerprint.toLowerCase()
    ? Object.freeze({ status: 'IDEMPOTENT_REPLAY', code: null, keyScope: 'SOURCE_AND_SUBMISSION_ID' })
    : Object.freeze({ status: 'CONFLICT', code: 'SUBMISSION_CONTENT_CHANGED', keyScope: 'SOURCE_AND_SUBMISSION_ID' });
}

function evaluateIntakeReadiness(input = {}) {
  const blockers = [];
  if (input.sourceStatus !== 'TARGET_MATCHED') blockers.push('SOURCE_NOT_APPROVED');
  if (!['LEGACY_51', 'PARASITE_53'].includes(input.schemaVersion)) blockers.push('SCHEMA_UNKNOWN');
  if (input.schemaStatus !== 'MATCHED') blockers.push('SCHEMA_NOT_MATCHED');
  if (input.requiredFieldsStatus !== 'VALID') blockers.push('REQUIRED_FIELDS_NOT_VALIDATED');
  if (input.consentEvidenceStatus !== 'VERIFIED') blockers.push('CONSENT_EVIDENCE_NOT_VERIFIED');
  if (input.signaturePreservationStatus !== 'PRESERVED') blockers.push('SIGNATURE_NOT_PRESERVED');
  if (input.replayStatus === 'CONFLICT' || input.replayStatus === 'NEEDS_REVIEW') blockers.push('SUBMISSION_REPLAY_CONFLICT');
  else if (input.replayStatus !== 'NEW' && input.replayStatus !== 'IDEMPOTENT_REPLAY') blockers.push('SUBMISSION_REPLAY_UNKNOWN');
  if (input.persistenceStatus === 'PARTIAL') blockers.push('PARTIAL_PERSISTENCE_REQUIRES_MANUAL_REVIEW');
  else if (input.persistenceStatus === 'FAILED_BEFORE_WRITE') blockers.push('PERSISTENCE_FAILED_BEFORE_WRITE');
  else if (input.persistenceStatus !== 'NOT_ATTEMPTED') blockers.push('PERSISTENCE_STATE_UNKNOWN');

  const status = blockers.includes('PARTIAL_PERSISTENCE_REQUIRES_MANUAL_REVIEW')
    ? 'NEEDS_REVIEW' : blockers.length ? 'BLOCKED' : 'READY_FOR_REVIEW';
  return Object.freeze({
    status,
    blockers: Object.freeze(blockers),
    duplicateCreationAllowed: false,
    retryPolicy: input.persistenceStatus === 'FAILED_BEFORE_WRITE' ? 'REVALIDATE_BEFORE_RETRY' : 'NO_AUTOMATIC_RETRY',
    operationalActivationAllowed: false,
    persistencePerformed: false
  });
}

function transitionIntakeState(current, next, guards = {}) {
  if (!INTAKE_STATES.includes(current) || !INTAKE_STATES.includes(next)) {
    return Object.freeze({ accepted: false, code: 'INTAKE_STATE_UNKNOWN', state: 'BLOCKED' });
  }
  if (!INTAKE_TRANSITIONS[current].includes(next)) {
    return Object.freeze({ accepted: false, code: 'INTAKE_TRANSITION_NOT_ALLOWED', state: current });
  }
  if (next === 'READY_FOR_REVIEW' &&
      (guards.validationPassed !== true || guards.consentEvidenceVerified !== true || guards.signaturePreserved !== true)) {
    return Object.freeze({ accepted: false, code: 'REVIEW_READINESS_GUARDS_UNMET', state: current });
  }
  if (next === 'COMPLETED' &&
      (guards.humanReviewApproved !== true || guards.persistenceCommitted !== true || guards.signaturePreserved !== true)) {
    return Object.freeze({ accepted: false, code: 'COMPLETION_GUARDS_UNMET', state: current });
  }
  return Object.freeze({ accepted: true, code: null, state: next });
}

module.exports = {
  SIGNATURE_PRESERVATION_STATES,
  INTAKE_STATES,
  INTAKE_TRANSITIONS,
  CONTRACT_EVIDENCE_RECORD_FIELDS,
  evaluateSignaturePreservation,
  classifySubmissionReplay,
  evaluateIntakeReadiness,
  transitionIntakeState
};
