'use strict';

// Development-only persistent ledger contract. The adapter accepts narrow
// injected ports; this repository contains no Google API client or credentials.
const DEVELOPMENT_SPREADSHEET_ID = '1oL5uF07W0jLtT_KdicGB04cTVG7By7TmPgcGgnsPycM';
const DEVELOPMENT_SHEET_NAME = 'Sheet1';
const LEDGER_HEADERS = Object.freeze([
  'recordType', 'sourceSystem', 'submissionId', 'idempotencyKey', 'contentFingerprint',
  'applicationId', 'state', 'revision', 'attemptCount', 'createdAt', 'updatedAt',
  'lastErrorCode', 'manualReviewRequired', 'persistencePhase', 'issuanceEffectCount',
  'accountingEffectCount', 'notificationEffectCount', 'schemaVersion', 'fixtureMode',
  'sourceRowNumber', 'runId', 'recoveryAction', 'lastOutcome', 'auditReference',
  'payloadIncluded', 'commitMarker'
]);

const TRANSITIONS = Object.freeze({
  PENDING: Object.freeze(['PROCESSING', 'FAILED']),
  PROCESSING: Object.freeze(['COMPLETED', 'FAILED', 'NEEDS_REVIEW']),
  FAILED: Object.freeze(['PROCESSING', 'NEEDS_REVIEW']),
  NEEDS_REVIEW: Object.freeze([]),
  COMPLETED: Object.freeze([])
});

function ledgerError(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

function validFingerprint(value) { return typeof value === 'string' && /^[a-f\d]{64}$/i.test(value); }
function valueOf(record, key) { return record[key] === null || record[key] === undefined ? '' : String(record[key]); }

function validateLedgerSnapshot(snapshot) {
  if (!snapshot || !Array.isArray(snapshot.headers) ||
      snapshot.headers.length !== LEDGER_HEADERS.length ||
      snapshot.headers.some((header, index) => header !== LEDGER_HEADERS[index])) {
    throw ledgerError('LEDGER_SCHEMA_MISMATCH');
  }
  if (!Array.isArray(snapshot.rows)) throw ledgerError('LEDGER_SNAPSHOT_INVALID');
  for (const row of snapshot.rows) {
    if (!Array.isArray(row) || row.length > LEDGER_HEADERS.length) throw ledgerError('LEDGER_ROW_WIDTH_INVALID');
  }
  return snapshot.rows.map(row => [...row, ...Array(LEDGER_HEADERS.length - row.length).fill('')]);
}

function validateRecord(record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) throw ledgerError('LEDGER_RECORD_INVALID');
  if (record.sourceSystem !== 'TALLY_DEV' || typeof record.submissionId !== 'string' || !record.submissionId.trim()) {
    throw ledgerError('LEDGER_SUBMISSION_ID_INVALID');
  }
  if (record.idempotencyKey !== `TALLY_DEV:${record.submissionId}`) throw ledgerError('LEDGER_IDEMPOTENCY_KEY_INVALID');
  if (!validFingerprint(record.contentFingerprint)) throw ledgerError('LEDGER_FINGERPRINT_INVALID');
  if (!['LEGACY_51', 'PARASITE_53'].includes(record.schemaVersion)) throw ledgerError('LEDGER_SCHEMA_VERSION_INVALID');
}

function recordToRow(record) {
  validateRecord(record);
  const value = {
    recordType: 'DEVELOPMENT_INTAKE_PROBE',
    sourceSystem: record.sourceSystem,
    submissionId: record.submissionId,
    idempotencyKey: record.idempotencyKey,
    contentFingerprint: record.contentFingerprint,
    applicationId: record.applicationId || '',
    state: record.state || 'PENDING',
    revision: Number.isSafeInteger(record.revision) ? record.revision : 1,
    attemptCount: Number.isSafeInteger(record.attemptCount) ? record.attemptCount : 1,
    createdAt: record.createdAt || '',
    updatedAt: record.updatedAt || record.createdAt || '',
    lastErrorCode: record.lastErrorCode || '',
    manualReviewRequired: record.manualReviewRequired === true,
    persistencePhase: record.persistencePhase || 'IDEMPOTENCY_ONLY',
    issuanceEffectCount: 0,
    accountingEffectCount: 0,
    notificationEffectCount: 0,
    schemaVersion: record.schemaVersion,
    fixtureMode: 'READ_ONLY_SOURCE_ID_ONLY',
    sourceRowNumber: Number.isSafeInteger(record.sourceRowNumber) ? record.sourceRowNumber : '',
    runId: record.runId || '',
    recoveryAction: record.recoveryAction || '',
    lastOutcome: record.lastOutcome || '',
    auditReference: record.auditReference || '',
    payloadIncluded: false,
    commitMarker: record.commitMarker || ''
  };
  return LEDGER_HEADERS.map(header => value[header]);
}

function rowToRecord(row, rowIndex) {
  return Object.freeze({
    recordType: row[0], sourceSystem: row[1], submissionId: row[2], idempotencyKey: row[3],
    contentFingerprint: row[4], applicationId: row[5] || null, state: row[6], revision: Number(row[7]),
    attemptCount: Number(row[8]), rowIndex, manualReviewRequired: row[12] === true || row[12] === 'true',
    persistencePhase: row[13], fixtureMode: row[18], schemaVersion: row[17],
    issuanceEffectCount: Number(row[14]) || 0, accountingEffectCount: Number(row[15]) || 0,
    notificationEffectCount: Number(row[16]) || 0
  });
}

function createDevelopmentSheetsLedger({ spreadsheetId, sheetName, readSnapshot, writeHeader, appendRow, updateRow, lock, now } = {}) {
  if (spreadsheetId !== DEVELOPMENT_SPREADSHEET_ID || sheetName !== DEVELOPMENT_SHEET_NAME) {
    throw ledgerError('LEDGER_TARGET_NOT_ALLOWLISTED');
  }
  if (typeof readSnapshot !== 'function' || typeof writeHeader !== 'function' ||
      typeof appendRow !== 'function' || typeof updateRow !== 'function') {
    throw ledgerError('LEDGER_PORTS_REQUIRED');
  }
  if (!lock || typeof lock.runExclusive !== 'function') throw ledgerError('LEDGER_SHARED_LOCK_REQUIRED');
  if (typeof now !== 'function') throw ledgerError('LEDGER_CLOCK_REQUIRED');

  async function read() {
    let snapshot;
    try { snapshot = await readSnapshot({ spreadsheetId, sheetName, range: 'A1:Z1000' }); }
    catch (_) { throw ledgerError('LEDGER_READ_FAILED'); }
    return validateLedgerSnapshot(snapshot);
  }

  async function initialize() {
    return lock.runExclusive(async () => {
      let snapshot;
      try { snapshot = await readSnapshot({ spreadsheetId, sheetName, range: 'A1:Z1000' }); }
      catch (_) { return { status: 'BLOCKED', code: 'LEDGER_READ_FAILED' }; }
      if (snapshot?.headers?.length === LEDGER_HEADERS.length &&
          snapshot.headers.every((header, index) => header === LEDGER_HEADERS[index])) {
        return { status: 'ALREADY_INITIALIZED', code: null };
      }
      if (snapshot?.headers?.length || !Array.isArray(snapshot?.rows) || snapshot.rows.length) {
        return { status: 'BLOCKED', code: 'LEDGER_INITIALIZATION_TARGET_NOT_EMPTY' };
      }
      try {
        await writeHeader({ spreadsheetId, sheetName, headers: [...LEDGER_HEADERS] });
        return { status: 'INITIALIZED', code: null };
      } catch (_) {
        let after;
        try { after = await readSnapshot({ spreadsheetId, sheetName, range: 'A1:Z1000' }); }
        catch (_) { return { status: 'NEEDS_REVIEW', code: 'LEDGER_HEADER_WRITE_RESULT_UNKNOWN' }; }
        const matched = after?.headers?.length === LEDGER_HEADERS.length &&
          after.headers.every((header, index) => header === LEDGER_HEADERS[index]);
        return matched
          ? { status: 'INITIALIZED_RESPONSE_LOST', code: 'LEDGER_HEADER_RESPONSE_LOST' }
          : { status: 'NEEDS_REVIEW', code: 'LEDGER_HEADER_WRITE_NOT_CONFIRMED' };
      }
    });
  }

  async function lookup(rows, submissionId) {
    const records = rows.map((row, index) => rowToRecord(row, index + 2))
      .filter(record => record.idempotencyKey === `TALLY_DEV:${submissionId}`);
    if (records.length > 1) return { status: 'NEEDS_REVIEW', code: 'DUPLICATE_LEDGER_KEYS', record: null };
    return { status: 'FOUND', code: null, record: records[0] || null };
  }

  async function find(submissionId) {
    if (typeof submissionId !== 'string' || !submissionId.trim()) throw ledgerError('LEDGER_SUBMISSION_ID_INVALID');
    const rows = await read();
    return lookup(rows, submissionId);
  }

  async function createPending(record) {
    validateRecord(record);
    return lock.runExclusive(async () => {
      const rows = await read();
      const prior = await lookup(rows, record.submissionId);
      if (prior.status === 'NEEDS_REVIEW') return prior;
      if (prior.record) {
        if (prior.record.contentFingerprint !== record.contentFingerprint) {
          return { status: 'CONFLICT', code: 'SUBMISSION_CONTENT_CHANGED', record: prior.record };
        }
        return { status: 'IDEMPOTENT_REPLAY', code: null, record: prior.record };
      }
      const row = recordToRow({ ...record, state: 'PENDING', revision: 1, attemptCount: 1, createdAt: String(now()) });
      try {
        await appendRow({ spreadsheetId, sheetName, row });
      } catch (_) {
        let after;
        try { after = await read(); } catch (_) { return { status: 'NEEDS_REVIEW', code: 'APPEND_RESULT_UNKNOWN', record: null }; }
        const check = await lookup(after, record.submissionId);
        if (check.status === 'FOUND' && check.record?.contentFingerprint === record.contentFingerprint) {
          return { status: 'PERSISTED_RESPONSE_LOST', code: 'APPEND_RESPONSE_LOST', record: check.record };
        }
        return { status: 'FAILED_BEFORE_WRITE', code: 'APPEND_FAILED_CONFIRMED_ABSENT', record: null };
      }
      return { status: 'CREATED', code: null, record: Object.freeze({ ...record, state: 'PENDING', revision: 1 }) };
    });
  }

  async function transition(submissionId, expectedRevision, nextState, patch = {}) {
    if (typeof submissionId !== 'string' || !submissionId.trim()) throw ledgerError('LEDGER_SUBMISSION_ID_INVALID');
    if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 1) throw ledgerError('LEDGER_REVISION_INVALID');
    if (!Object.hasOwn(TRANSITIONS, nextState)) throw ledgerError('LEDGER_STATE_INVALID');
    return lock.runExclusive(async () => {
      const rows = await read();
      const found = await lookup(rows, submissionId);
      if (found.status !== 'FOUND' || !found.record) return found.status === 'NEEDS_REVIEW' ? found : { status: 'NOT_FOUND', code: 'LEDGER_RECORD_NOT_FOUND', record: null };
      const current = found.record;
      if (current.revision !== expectedRevision) return { status: 'CONFLICT', code: 'LEDGER_REVISION_CONFLICT', record: current };
      if (!TRANSITIONS[current.state]?.includes(nextState)) return { status: 'CONFLICT', code: 'LEDGER_TRANSITION_INVALID', record: current };
      const existingRow = rows[current.rowIndex - 2];
      const updated = [...existingRow];
      updated[6] = nextState;
      updated[7] = expectedRevision + 1;
      updated[8] = Number(existingRow[8] || 0) + (nextState === 'PROCESSING' ? 1 : 0);
      updated[10] = String(now());
      updated[11] = patch.lastErrorCode ? String(patch.lastErrorCode) : '';
      updated[12] = nextState === 'NEEDS_REVIEW';
      updated[13] = patch.persistencePhase ? String(patch.persistencePhase) : nextState;
      updated[21] = patch.recoveryAction ? String(patch.recoveryAction) : '';
      updated[22] = patch.lastOutcome ? String(patch.lastOutcome) : nextState;
      updated[25] = `${nextState}:${expectedRevision + 1}`;
      try {
        await updateRow({ spreadsheetId, sheetName, rowIndex: current.rowIndex, row: updated, expectedRevision });
      } catch (_) {
        let after;
        try { after = await read(); } catch (_) { return { status: 'NEEDS_REVIEW', code: 'UPDATE_RESULT_UNKNOWN', record: null }; }
        const check = await lookup(after, submissionId);
        if (check.record?.state === nextState && check.record?.revision === expectedRevision + 1) {
          return { status: 'PERSISTED_RESPONSE_LOST', code: 'UPDATE_RESPONSE_LOST', record: check.record };
        }
        return { status: 'NEEDS_REVIEW', code: 'UPDATE_NOT_CONFIRMED', record: check.record };
      }
      return { status: 'UPDATED', code: null, record: rowToRecord(updated, current.rowIndex) };
    });
  }

  return Object.freeze({ kind: 'DEVELOPMENT_SHEETS_LEDGER', initialize, find, createPending, transition });
}

module.exports = {
  DEVELOPMENT_SPREADSHEET_ID, DEVELOPMENT_SHEET_NAME, LEDGER_HEADERS,
  TRANSITIONS, validateLedgerSnapshot, validateRecord, recordToRow,
  createDevelopmentSheetsLedger
};
