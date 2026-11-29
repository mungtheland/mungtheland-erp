'use strict';

// Pure evidence-shape validator. It never persists, fetches, or echoes submitted data.
const REQUIRED_CONSENT_KEYS = Object.freeze([
  'contractTerms',
  'incidentLiability',
  'truthfulSafetyDisclosure',
  'emergencyCare',
  'personalDataUse'
]);

const ACCEPTED_CONSENT_STATES = new Set(['ACCEPTED_VERIFIED']);
const PHOTO_VIDEO_STATES = new Set(['ACCEPTED_VERIFIED', 'DECLINED_VERIFIED']);
const VALID_SIGNATURE_FORMATS = new Set(['HTTPS_URL']);

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isValidIsoDate(value) {
  return isNonEmptyString(value) && !Number.isNaN(Date.parse(value));
}

function isValidSha256Hex(value) {
  return typeof value === 'string' && /^[a-f\d]{64}$/i.test(value);
}

function evaluateContractEvidence(bundle) {
  if (!bundle || typeof bundle !== 'object' || Array.isArray(bundle)) {
    return Object.freeze({ status: 'BLOCKED', issues: Object.freeze(['EVIDENCE_BUNDLE_INVALID']), operationalActivationAllowed: false });
  }

  const issues = [];
  if (!isNonEmptyString(bundle.contractId)) issues.push('CONTRACT_ID_MISSING');
  if (!isNonEmptyString(bundle.submissionId)) issues.push('SUBMISSION_ID_MISSING');
  if (!isValidIsoDate(bundle.submittedAt)) issues.push('SUBMITTED_AT_INVALID');
  if (!isNonEmptyString(bundle.contractVersion)) issues.push('CONTRACT_VERSION_MISSING');
  if (!isNonEmptyString(bundle.clauseVersion)) issues.push('CLAUSE_VERSION_MISSING');

  const consents = Array.isArray(bundle.requiredConsents) ? bundle.requiredConsents : [];
  const byKey = new Map();
  for (const consent of consents) {
    if (consent && REQUIRED_CONSENT_KEYS.includes(consent.key)) {
      byKey.set(consent.key, (byKey.get(consent.key) || 0) + 1);
    }
  }

  for (const key of REQUIRED_CONSENT_KEYS) {
    const matching = consents.filter(consent => consent && consent.key === key);
    if (byKey.get(key) > 1) {
      issues.push(`CONSENT_DUPLICATE:${key}`);
      continue;
    }
    if (matching.length === 0 || matching[0].status === 'EMPTY' || matching[0].status === 'MISSING_EVIDENCE') {
      issues.push(`CONSENT_EVIDENCE_MISSING:${key}`);
    } else if (!ACCEPTED_CONSENT_STATES.has(matching[0].status)) {
      issues.push(`CONSENT_MEANING_UNVERIFIED:${key}`);
    }
  }

  const photoVideo = bundle.photoVideoConsent;
  if (!photoVideo || !PHOTO_VIDEO_STATES.has(photoVideo.status)) {
    issues.push('PHOTO_VIDEO_MEANING_UNVERIFIED');
  }

  const signature = bundle.signature;
  if (!signature || signature.referenceStatus !== 'PRESENT') {
    issues.push('SIGNATURE_REFERENCE_MISSING');
  } else if (!VALID_SIGNATURE_FORMATS.has(signature.format)) {
    issues.push('SIGNATURE_REFERENCE_FORMAT_INVALID');
  }
  if (!signature || signature.originalPreservationStatus !== 'PRESERVED') {
    issues.push('SIGNATURE_ORIGINAL_NOT_PRESERVED');
  }

  const integrity = bundle.integrity;
  if (!integrity || integrity.algorithm !== 'SHA-256' || !isValidSha256Hex(integrity.digest)) {
    issues.push('INTEGRITY_PROOF_MISSING_OR_INVALID');
  }

  const frozenIssues = Object.freeze(issues);
  return Object.freeze({
    status: issues.length === 0 ? 'COMPLETE_FOR_HUMAN_REVIEW' : 'NEEDS_REVIEW',
    issues: frozenIssues,
    requiredConsentCount: REQUIRED_CONSENT_KEYS.length,
    acceptedConsentCount: consents.filter(consent => consent && REQUIRED_CONSENT_KEYS.includes(consent.key) && ACCEPTED_CONSENT_STATES.has(consent.status)).length,
    photoVideoDeclined: Boolean(photoVideo && photoVideo.status === 'DECLINED_VERIFIED'),
    operationalActivationAllowed: false,
    persistencePerformed: false
  });
}

module.exports = { REQUIRED_CONSENT_KEYS, evaluateContractEvidence };
