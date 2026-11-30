'use strict';

// Pure, no-write gate for linking a Tally DEV payment submission to trusted ERP IDs.
// No names, phone numbers, or client-supplied approvals are used as identity evidence.
const DEV_FORM_ID = 'VpJWxM';
const DEV_SPREADSHEET_ID = '1bnBBzAEOKxk_YnSKKMpCL5iBYLT9-I8Op51N8W37Z2k';
const VALID_ID = /^[A-Za-z0-9._:-]{1,160}$/;
const validId = value => typeof value === 'string' && VALID_ID.test(value);
const blocked = reason => Object.freeze({ status: 'NEEDS_REVIEW', reason, writes: 0, paymentEligible: false });

function validatePaymentSubmissionLink({ submission, application, contract, existingLinks } = {}) {
  if (!submission || submission.environment !== 'DEV' || submission.formId !== DEV_FORM_ID ||
      submission.spreadsheetId !== DEV_SPREADSHEET_ID || !validId(submission.submissionId))
    return blocked('DEV_SOURCE_UNVERIFIED');
  if (!Array.isArray(existingLinks)) return blocked('LINK_HISTORY_UNAVAILABLE');
  if (existingLinks.some(x => !x || typeof x !== 'object' || !validId(x.submissionId)))
    return blocked('LINK_HISTORY_INVALID');
  const sameSubmission = existingLinks.filter(x => x.submissionId === submission.submissionId);
  if (sameSubmission.length > 1) return blocked('DUPLICATE_SUBMISSION_HISTORY');
  if (!application || !validId(application.applicationId) ||
      application.source !== 'TRUSTED_ERP' || application.status !== 'APPROVED')
    return blocked('APPLICATION_ID_UNVERIFIED');
  if (!contract || !validId(contract.contractId) ||
      contract.source !== 'TRUSTED_ERP' || contract.applicationId !== application.applicationId ||
      contract.status !== 'SIGNED')
    return blocked('CONTRACT_ID_UNVERIFIED');
  if (application.contractId !== contract.contractId)
    return blocked('APPLICATION_CONTRACT_MISMATCH');
  if (sameSubmission.length === 1) {
    const prior = sameSubmission[0];
    // Existing review rows are never appended a second time or silently promoted.
    // A separate authenticated, conditional update is required to resolve them.
    if (prior.status === 'NEEDS_REVIEW' && !prior.applicationId && !prior.contractId)
      return blocked('EXISTING_REVIEW_REQUIRES_RESOLUTION');
    if (prior.applicationId === application.applicationId && prior.contractId === contract.contractId &&
        prior.status === 'LINKED')
      return Object.freeze({ status: 'REPLAY', writes: 0, paymentEligible: false });
    return blocked('SUBMISSION_LINK_CONFLICT');
  }
  if (existingLinks.some(x => x.applicationId === application.applicationId || x.contractId === contract.contractId))
    return blocked('ERP_TARGET_ALREADY_LINKED');
  return Object.freeze({
    status: 'LINK_READY', submissionId: submission.submissionId,
    applicationId: application.applicationId, contractId: contract.contractId,
    writes: 0, paymentEligible: false
  });
}

module.exports = { DEV_FORM_ID, DEV_SPREADSHEET_ID, validatePaymentSubmissionLink };
