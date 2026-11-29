'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { REQUIRED_CONSENT_KEYS, evaluateContractEvidence } = require('./tally-contract-evidence');

const validSyntheticBundle = () => ({
  contractId: 'SYNTHETIC-CONTRACT-001',
  submissionId: 'SYNTHETIC-SUBMISSION-001',
  submittedAt: '2026-11-29T01:00:00.000Z',
  contractVersion: 'SYNTHETIC-1.0',
  clauseVersion: 'SYNTHETIC-CLAUSES-1',
  requiredConsents: REQUIRED_CONSENT_KEYS.map(key => ({ key, status: 'ACCEPTED_VERIFIED' })),
  photoVideoConsent: { status: 'DECLINED_VERIFIED' },
  signature: { referenceStatus: 'PRESENT', format: 'HTTPS_URL', originalPreservationStatus: 'PRESERVED' },
  integrity: { algorithm: 'SHA-256', digest: 'a'.repeat(64) }
});

test('missing consent evidence is reported without echoing submitted values', () => {
  const bundle = validSyntheticBundle();
  bundle.requiredConsents = bundle.requiredConsents.slice(1);
  const result = evaluateContractEvidence(bundle);
  assert.equal(result.status, 'NEEDS_REVIEW');
  assert.ok(result.issues.includes('CONSENT_EVIDENCE_MISSING:contractTerms'));
  assert.equal(JSON.stringify(result).includes(bundle.submissionId), false);
});

test('present consent values with unverified meaning never count as accepted', () => {
  const bundle = validSyntheticBundle();
  bundle.requiredConsents[0] = { key: 'contractTerms', status: 'MEANING_UNVERIFIED', value: 'PRIVATE-SYNTHETIC-TOKEN' };
  const result = evaluateContractEvidence(bundle);
  assert.equal(result.acceptedConsentCount, 4);
  assert.ok(result.issues.includes('CONSENT_MEANING_UNVERIFIED:contractTerms'));
  assert.equal(JSON.stringify(result).includes('PRIVATE-SYNTHETIC-TOKEN'), false);
});

test('partial required consent evidence remains review-required', () => {
  const bundle = validSyntheticBundle();
  bundle.requiredConsents[2] = { key: 'truthfulSafetyDisclosure', status: 'EMPTY' };
  assert.ok(evaluateContractEvidence(bundle).issues.includes('CONSENT_EVIDENCE_MISSING:truthfulSafetyDisclosure'));
});

test('photo-video decline is valid and does not block evidence review', () => {
  const result = evaluateContractEvidence(validSyntheticBundle());
  assert.equal(result.photoVideoDeclined, true);
  assert.equal(result.status, 'COMPLETE_FOR_HUMAN_REVIEW');
  assert.equal(result.operationalActivationAllowed, false);
});

test('missing signature reference and malformed signature format are distinguished', () => {
  const missing = validSyntheticBundle();
  missing.signature.referenceStatus = 'EMPTY';
  assert.ok(evaluateContractEvidence(missing).issues.includes('SIGNATURE_REFERENCE_MISSING'));
  const malformed = validSyntheticBundle();
  malformed.signature.format = 'NON_URL_STRING';
  assert.ok(evaluateContractEvidence(malformed).issues.includes('SIGNATURE_REFERENCE_FORMAT_INVALID'));
});

test('signature original not preserved is surfaced as an unresolved issue', () => {
  const bundle = validSyntheticBundle();
  bundle.signature.originalPreservationStatus = 'NOT_PRESERVED';
  assert.ok(evaluateContractEvidence(bundle).issues.includes('SIGNATURE_ORIGINAL_NOT_PRESERVED'));
});

test('contract version, submission id, and integrity evidence are required', () => {
  const bundle = validSyntheticBundle();
  bundle.contractVersion = '';
  bundle.submissionId = '';
  bundle.integrity.digest = '';
  const issues = evaluateContractEvidence(bundle).issues;
  assert.ok(issues.includes('CONTRACT_VERSION_MISSING'));
  assert.ok(issues.includes('SUBMISSION_ID_MISSING'));
  assert.ok(issues.includes('INTEGRITY_PROOF_MISSING_OR_INVALID'));
});

test('unresolved evidence cannot pass operational approval even when shape is complete', () => {
  const result = evaluateContractEvidence(validSyntheticBundle());
  assert.equal(result.status, 'COMPLETE_FOR_HUMAN_REVIEW');
  assert.equal(result.operationalActivationAllowed, false);
  assert.equal(result.persistencePerformed, false);
});

test('duplicate consent groups are rejected without exposing values', () => {
  const bundle = validSyntheticBundle();
  bundle.requiredConsents.push({ key: 'contractTerms', status: 'ACCEPTED_VERIFIED', token: 'SYNTHETIC-SECRET' });
  const result = evaluateContractEvidence(bundle);
  assert.ok(result.issues.includes('CONSENT_DUPLICATE:contractTerms'));
  assert.equal(JSON.stringify(result).includes('SYNTHETIC-SECRET'), false);
});
