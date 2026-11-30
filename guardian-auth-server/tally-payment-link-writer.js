'use strict';

const { validatePaymentSubmissionLink, DEV_SPREADSHEET_ID } = require('./tally-payment-link-preflight');

const SHEET_NAME = 'DEV_ID_연결검토';
const HEADERS = Object.freeze([
  'sourceSubmissionId','paymentRequestId','applicationId','contractId',
  'productId','catalogVersion','linkStatus','reviewReason','updatedAtServer'
]);
const LOCKED = 'LOCK_UNAVAILABLE';
const failure = (reason, status = 'NEEDS_REVIEW') =>
  Object.freeze({ status, reason, writes: 0, paymentEligible: false });

function parseSnapshot(snapshot) {
  if (!snapshot || !Array.isArray(snapshot.headers) ||
      snapshot.headers.length !== HEADERS.length ||
      !HEADERS.every((h,i) => snapshot.headers[i] === h) ||
      !Array.isArray(snapshot.rows)) return null;
  const links = [];
  for (const row of snapshot.rows) {
    if (!Array.isArray(row) || row.length > HEADERS.length) return null;
    if (row.every(value => value === '' || value === null || value === undefined)) continue;
    if (typeof row[0] !== 'string' || !row[0]) return null;
    links.push({
      submissionId: row[0], applicationId: row[2], contractId: row[3],
      status: row[6]
    });
  }
  return links;
}

/**
 * All I/O is supplied by trusted server ports. Never accept spreadsheet ID,
 * sheet name, ERP snapshots or a writer from an HTTP request body.
 * The lock MUST be shared by all writers of this sheet (distributed lock);
 * an in-process mutex alone is insufficient across server instances.
 */
function createDevPaymentLinkWriter(ports = {}) {
  const { spreadsheetId, sheetName, lock, readSnapshot, appendRow,
    loadApplication, loadContract, now } = ports;
  // Do not mistake an in-process mutex for cross-instance write safety.
  const configured = ports.distributedLockVerified === true &&
    ports.atomicAppendVerified === true &&
    spreadsheetId === DEV_SPREADSHEET_ID &&
    sheetName === SHEET_NAME && lock && typeof lock.runExclusive === 'function' &&
    typeof readSnapshot === 'function' && typeof appendRow === 'function' &&
    typeof loadApplication === 'function' && typeof loadContract === 'function' &&
    typeof now === 'function';

  async function execute({ submission } = {}) {
    if (!configured) return failure('DEV_WRITER_NOT_CONFIGURED');
    if (!submission || submission.environment !== 'DEV' ||
        submission.spreadsheetId !== DEV_SPREADSHEET_ID)
      return failure('DEV_SOURCE_UNVERIFIED');
    try {
      return await lock.runExclusive(async () => {
        let snapshot, application, contract;
        try {
          snapshot = await readSnapshot();
          const links = parseSnapshot(snapshot);
          if (!links) return failure('LINK_SHEET_SCHEMA_INVALID');
          // ERP IDs come only from trusted server-side lookups keyed by Tally ID.
          application = await loadApplication(submission.submissionId);
          contract = application?.applicationId
            ? await loadContract(application.applicationId) : null;
          const decision = validatePaymentSubmissionLink({
            submission, application, contract, existingLinks: links
          });
          if (decision.status !== 'LINK_READY') return decision;
          const timestamp = now();
          if (typeof timestamp !== 'string' || !Number.isFinite(Date.parse(timestamp)) ||
              !(/^[0-9]{4}-[0-9]{2}-[0-9]{2}T/.test(timestamp)))
            return failure('SERVER_TIME_INVALID');
          const row = [
            submission.submissionId, '', decision.applicationId,
            decision.contractId, '', '', 'LINKED', '', timestamp
          ];
          try {
            await appendRow({ row, spreadsheetId: DEV_SPREADSHEET_ID, sheetName: SHEET_NAME });
          } catch (_) {
            // A write may have committed even if its response was lost.
            return failure('APPEND_RESULT_UNCERTAIN', 'NEEDS_RECONCILIATION');
          }
          return Object.freeze({
            status: 'LINKED', submissionId: submission.submissionId,
            applicationId: decision.applicationId, contractId: decision.contractId,
            writes: 1, paymentEligible: false
          });
        } catch (_) {
          return failure('TRUSTED_READ_UNAVAILABLE');
        }
      });
    } catch (_) {
      return failure(LOCKED);
    }
  }
  return Object.freeze({ execute });
}

module.exports = { SHEET_NAME, HEADERS, parseSnapshot, createDevPaymentLinkWriter };
