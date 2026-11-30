'use strict';

const { DEV_FORM_ID, DEV_SPREADSHEET_ID } = require('./tally-payment-link-preflight');
const { SHEET_NAME, HEADERS } = require('./tally-payment-link-writer');
const ID = /^[A-Za-z0-9._:-]{1,160}$/;
const validId = value => typeof value === 'string' && ID.test(value);
const fail = reason => Object.freeze({ status: 'NEEDS_REVIEW', reason, writes: 0, paymentEligible: false });
const iso = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value));

/**
 * Resolve an existing review row only through server-trusted ERP snapshots and
 * an authenticated co-owner. A single shared distributed lock must protect
 * read/compare/update across all server instances. updateRow MUST implement
 * compare-and-set on the complete old row; it must not blindly overwrite.
 * No payment approval or pass issuance is performed.
 */
function createDevPaymentReviewResolver(ports = {}) {
  const { spreadsheetId, sheetName, lock, readSnapshot, updateRowIfUnchanged,
    loadApplication, loadContract, authenticate, partnerSubjectIds, now } = ports;
  // Google Sheets values.update is NOT an atomic compare-and-set operation.
  // Require an independently implemented atomic CAS and distributed lock.
  const ready = ports.atomicCompareAndSetVerified === true &&
    ports.distributedLockVerified === true &&
    spreadsheetId === DEV_SPREADSHEET_ID && sheetName === SHEET_NAME &&
    lock && typeof lock.runExclusive === 'function' &&
    [readSnapshot, updateRowIfUnchanged, loadApplication, loadContract, authenticate, now]
      .every(x => typeof x === 'function') &&
    Array.isArray(partnerSubjectIds) && partnerSubjectIds.length === 2 &&
    new Set(partnerSubjectIds).size === 2 && partnerSubjectIds.every(validId);

  async function resolve({ submission, idToken } = {}) {
    if (!ready) return fail('REVIEW_RESOLVER_NOT_CONFIGURED');
    if (!submission || submission.environment !== 'DEV' || submission.formId !== DEV_FORM_ID ||
      submission.spreadsheetId !== DEV_SPREADSHEET_ID || !validId(submission.submissionId))
      return fail('DEV_SOURCE_UNVERIFIED');
    if (typeof idToken !== 'string' || !idToken) return fail('TRUSTED_AUTHENTICATION_REQUIRED');
    let principal;
    try { principal = await authenticate(idToken); } catch (_) { return fail('TRUSTED_AUTHENTICATION_REQUIRED'); }
    if (!principal || principal.verified !== true || principal.status !== 'active' ||
      principal.role !== 'co-owner' || !partnerSubjectIds.includes(principal.subjectId))
      return fail('CO_OWNER_PERMISSION_REQUIRED');
    try {
      return await lock.runExclusive(async () => {
        let snapshot, application, contract;
        try {
          snapshot = await readSnapshot();
          if (!snapshot || !Array.isArray(snapshot.headers) ||
            snapshot.headers.length !== HEADERS.length ||
            !HEADERS.every((h,i) => snapshot.headers[i] === h) ||
            !Array.isArray(snapshot.rows)) return fail('LINK_SHEET_SCHEMA_INVALID');
          const matches = [];
          snapshot.rows.forEach((row,i) => {
            if (Array.isArray(row) && row[0] === submission.submissionId) matches.push({row,index:i});
          });
          if (matches.length !== 1) return fail(matches.length ? 'DUPLICATE_SUBMISSION_HISTORY' : 'REVIEW_ROW_NOT_FOUND');
          const {row,index} = matches[0];
          if (row.length > HEADERS.length) return fail('LINK_SHEET_SCHEMA_INVALID');
          if (row[6] === 'LINKED') return fail('ALREADY_LINKED_REQUIRES_SEPARATE_VERIFICATION');
          if (row[6] !== 'NEEDS_REVIEW' || row[2] || row[3])
            return fail('REVIEW_ROW_NOT_RESOLVABLE');
          application = await loadApplication(submission.submissionId);
          contract = application?.applicationId ? await loadContract(application.applicationId) : null;
          if (!application || application.source !== 'TRUSTED_ERP' ||
            application.status !== 'APPROVED' || !validId(application.applicationId) ||
            !contract || contract.source !== 'TRUSTED_ERP' || contract.status !== 'SIGNED' ||
            !validId(contract.contractId) || contract.applicationId !== application.applicationId ||
            application.contractId !== contract.contractId)
            return fail('ERP_APPLICATION_CONTRACT_UNVERIFIED');
          if (snapshot.rows.some((other,i) => i !== index && Array.isArray(other) &&
            (other[2] === application.applicationId || other[3] === contract.contractId)))
            return fail('ERP_TARGET_ALREADY_LINKED');
          const timestamp = now();
          if (!iso(timestamp)) return fail('SERVER_TIME_INVALID');
          const expected = Array.from({length:HEADERS.length},(_,i) => row[i] ?? '');
          const next = [...expected];
          next[2] = application.applicationId;
          next[3] = contract.contractId;
          next[6] = 'LINKED';
          next[7] = '';
          next[8] = timestamp;
          try {
            const changed = await updateRowIfUnchanged({
              spreadsheetId: DEV_SPREADSHEET_ID, sheetName: SHEET_NAME,
              rowIndex: index + 2, expected, row: next
            });
            if (changed !== true) return fail('REVIEW_ROW_CHANGED');
          } catch (_) {
            return Object.freeze({status:'NEEDS_RECONCILIATION',reason:'UPDATE_RESULT_UNCERTAIN',writes:0,paymentEligible:false});
          }
          return Object.freeze({status:'LINKED',submissionId:submission.submissionId,
            applicationId:application.applicationId,contractId:contract.contractId,
            writes:1,paymentEligible:false});
        } catch (_) { return fail('TRUSTED_READ_UNAVAILABLE'); }
      });
    } catch (_) { return fail('LOCK_UNAVAILABLE'); }
  }
  return Object.freeze({resolve});
}
module.exports = {createDevPaymentReviewResolver};
