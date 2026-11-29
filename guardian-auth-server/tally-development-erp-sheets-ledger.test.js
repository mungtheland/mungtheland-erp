'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  DEVELOPMENT_SPREADSHEET_ID, DEVELOPMENT_SHEET_NAME, LEDGER_HEADERS,
  createDevelopmentSheetsLedger
} = require('./tally-development-erp-sheets-ledger');

function fixture({ afterAppendWrite = false, afterUpdateWrite = false, failAppendBeforeWrite = false, failUpdateBeforeWrite = false } = {}) {
  const state = { headers: [], rows: [], reads: 0, writes: 0, appends: 0, updates: 0 };
  let appendFails = failAppendBeforeWrite;
  let updateFails = failUpdateBeforeWrite;
  let queue = Promise.resolve();
  const lock = { runExclusive(fn) {
    const result = queue.then(fn, fn);
    queue = result.then(() => undefined, () => undefined);
    return result;
  } };
  const ports = {
    spreadsheetId: DEVELOPMENT_SPREADSHEET_ID,
    sheetName: DEVELOPMENT_SHEET_NAME,
    lock,
    now: () => '2026-11-29T10:00:00.000Z',
    async readSnapshot() { state.reads += 1; return { headers: [...state.headers], rows: state.rows.map(row => [...row]) }; },
    async writeHeader({ headers }) { state.writes += 1; state.headers = [...headers]; },
    async appendRow({ row }) {
      state.writes += 1; state.appends += 1;
      if (appendFails) { appendFails = false; throw new Error('synthetic append failure'); }
      state.rows.push([...row]);
      if (afterAppendWrite) throw new Error('synthetic lost append response');
    },
    async updateRow({ rowIndex, row }) {
      state.writes += 1; state.updates += 1;
      if (updateFails) { updateFails = false; throw new Error('synthetic update failure'); }
      state.rows[rowIndex - 2] = [...row];
      if (afterUpdateWrite) throw new Error('synthetic lost update response');
    }
  };
  return { state, create: () => createDevelopmentSheetsLedger(ports) };
}

function record(submissionId = 'SYNTHETIC-SUBMISSION-1', fingerprint = 'a'.repeat(64)) {
  return {
    sourceSystem: 'TALLY_DEV', submissionId, idempotencyKey: `TALLY_DEV:${submissionId}`,
    contentFingerprint: fingerprint, schemaVersion: 'PARASITE_53',
    sourceRowNumber: 3, runId: 'SYNTHETIC-RUN', payloadIncluded: false
  };
}

test('initialization writes the exact 26-column header only to the allowlisted development sheet', async () => {
  const f = fixture(); const ledger = f.create();
  assert.equal(LEDGER_HEADERS.length, 26);
  assert.equal((await ledger.initialize()).status, 'INITIALIZED');
  assert.deepEqual(f.state.headers, [...LEDGER_HEADERS]);
  assert.equal(f.state.rows.length, 0);
  assert.equal(f.state.writes, 1);
  assert.equal((await ledger.initialize()).status, 'ALREADY_INITIALIZED');
  assert.equal(f.state.writes, 1);
});

test('non-empty or drifted initialization target is never overwritten', async () => {
  const f = fixture(); const ledger = f.create();
  f.state.headers = ['unrecognized'];
  assert.equal((await ledger.initialize()).code, 'LEDGER_INITIALIZATION_TARGET_NOT_EMPTY');
  assert.equal(f.state.writes, 0);
});

test('target ID, sheet name and shared lock are mandatory', () => {
  const f = fixture();
  assert.throws(() => createDevelopmentSheetsLedger({ ...f.create(), spreadsheetId: 'other' }), { code: 'LEDGER_TARGET_NOT_ALLOWLISTED' });
  assert.throws(() => createDevelopmentSheetsLedger({ spreadsheetId: DEVELOPMENT_SPREADSHEET_ID, sheetName: 'Other' }), { code: 'LEDGER_TARGET_NOT_ALLOWLISTED' });
  assert.throws(() => createDevelopmentSheetsLedger({
    spreadsheetId: DEVELOPMENT_SPREADSHEET_ID, sheetName: DEVELOPMENT_SHEET_NAME,
    readSnapshot: async () => ({}), writeHeader: async () => {}, appendRow: async () => {}, updateRow: async () => {}, now: () => ''
  }), { code: 'LEDGER_SHARED_LOCK_REQUIRED' });
});

test('same ID and same fingerprint replay after repository recreation without a second append', async () => {
  const f = fixture(); const first = f.create(); await first.initialize();
  assert.equal((await first.createPending(record())).status, 'CREATED');
  const restarted = f.create();
  const result = await restarted.createPending(record());
  assert.equal(result.status, 'IDEMPOTENT_REPLAY');
  assert.equal(f.state.rows.length, 1);
  assert.equal(f.state.appends, 1);
});

test('same ID with changed content conflicts; empty ID and malformed key are rejected', async () => {
  const f = fixture(); const ledger = f.create(); await ledger.initialize();
  await ledger.createPending(record());
  assert.equal((await ledger.createPending(record('SYNTHETIC-SUBMISSION-1', 'b'.repeat(64)))).status, 'CONFLICT');
  await assert.rejects(ledger.createPending(record('')), { code: 'LEDGER_SUBMISSION_ID_INVALID' });
  await assert.rejects(ledger.createPending({ ...record(), idempotencyKey: 'wrong' }), { code: 'LEDGER_IDEMPOTENCY_KEY_INVALID' });
  assert.equal(f.state.appends, 1);
});

test('shared lock serializes two adapter instances and persists one exact key', async () => {
  const f = fixture(); const a = f.create(); const b = f.create(); await a.initialize();
  const results = await Promise.all(Array.from({ length: 20 }, (_, i) => (i % 2 ? a : b).createPending(record())));
  assert.equal(results.filter(row => row.status === 'CREATED').length, 1);
  assert.equal(results.filter(row => row.status === 'IDEMPOTENT_REPLAY').length, 19);
  assert.equal(f.state.rows.length, 1);
});

test('duplicate existing keys require review rather than selecting one', async () => {
  const f = fixture(); const ledger = f.create(); await ledger.initialize();
  const row = require('./tally-development-erp-sheets-ledger').recordToRow(record());
  f.state.rows.push([...row], [...row]);
  assert.equal((await ledger.createPending(record())).status, 'NEEDS_REVIEW');
  assert.equal(f.state.appends, 0);
});

test('append response loss is resolved by reread and never automatically appended again', async () => {
  const f = fixture({ afterAppendWrite: true }); const ledger = f.create(); await ledger.initialize();
  assert.equal((await ledger.createPending(record())).status, 'PERSISTED_RESPONSE_LOST');
  assert.equal((await ledger.createPending(record())).status, 'IDEMPOTENT_REPLAY');
  assert.equal(f.state.appends, 1);
});

test('failed append is retryable only after an independent read confirms the key is absent', async () => {
  const f = fixture({ failAppendBeforeWrite: true }); const ledger = f.create(); await ledger.initialize();
  assert.equal((await ledger.createPending(record())).status, 'FAILED_BEFORE_WRITE');
  f.state.rows = [];
  const retry = f.create();
  assert.equal((await retry.createPending(record())).status, 'CREATED');
  assert.equal(f.state.rows.length, 1);
});

test('state transitions enforce revisions and recover through reread after a lost update response', async () => {
  const f = fixture({ afterUpdateWrite: true }); const ledger = f.create(); await ledger.initialize(); await ledger.createPending(record());
  assert.equal((await ledger.transition('SYNTHETIC-SUBMISSION-1', 1, 'PROCESSING')).status, 'PERSISTED_RESPONSE_LOST');
  assert.equal((await ledger.transition('SYNTHETIC-SUBMISSION-1', 1, 'PROCESSING')).code, 'LEDGER_REVISION_CONFLICT');
  assert.equal((await ledger.find('SYNTHETIC-SUBMISSION-1')).record.revision, 2);
});

test('failed state update remains NEEDS_REVIEW after readback and is not automatically retried', async () => {
  const f = fixture({ failUpdateBeforeWrite: true }); const ledger = f.create(); await ledger.initialize(); await ledger.createPending(record());
  assert.equal((await ledger.transition('SYNTHETIC-SUBMISSION-1', 1, 'PROCESSING')).status, 'NEEDS_REVIEW');
  assert.equal(f.state.updates, 1);
  assert.equal((await ledger.find('SYNTHETIC-SUBMISSION-1')).record.state, 'PENDING');
});

test('illegal state transition and schema drift fail closed', async () => {
  const f = fixture(); const ledger = f.create(); await ledger.initialize(); await ledger.createPending(record());
  assert.equal((await ledger.transition('SYNTHETIC-SUBMISSION-1', 1, 'COMPLETED')).code, 'LEDGER_TRANSITION_INVALID');
  f.state.headers[0] = 'changed';
  await assert.rejects(ledger.find('SYNTHETIC-SUBMISSION-1'), { code: 'LEDGER_SCHEMA_MISMATCH' });
});

test('rows and snapshots wider than the declared schema are rejected', async () => {
  const f = fixture(); const ledger = f.create(); await ledger.initialize();
  f.state.rows.push(Array(27).fill('unexpected'));
  await assert.rejects(ledger.find('SYNTHETIC-SUBMISSION-1'), { code: 'LEDGER_ROW_WIDTH_INVALID' });
});

test('rows persist ID-only markers and never contain intake payload or downstream effects', async () => {
  const f = fixture(); const ledger = f.create(); await ledger.initialize();
  await ledger.createPending(record());
  const row = f.state.rows[0];
  assert.equal(row.length, 26);
  assert.equal(row[18], 'READ_ONLY_SOURCE_ID_ONLY');
  assert.equal(row[24], false);
  assert.deepEqual([row[14], row[15], row[16]], [0, 0, 0]);
  assert.equal(row.includes('SYNTHETIC-CELL-1'), false);
});
