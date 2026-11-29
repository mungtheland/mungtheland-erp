'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const {
  DEVELOPMENT_SPREADSHEET_ID, DEVELOPMENT_SHEET_NAME, LEDGER_HEADERS,
  recordToRow, createDevelopmentSheetsLedger
} = require('./tally-development-erp-sheets-ledger');
const {
  createInProcessReentrantLock, createAdcAccessTokenProvider, createDevelopmentSheetsV4Ports
} = require('./tally-development-erp-sheets-v4-ports');

function synthetic(submissionId = 'SYNTH_MVP56_PORT_TEST_01') {
  return {
    sourceSystem: 'TALLY_DEV', submissionId,
    idempotencyKey: `TALLY_DEV:${submissionId}`,
    contentFingerprint: crypto.createHash('sha256').update(`synthetic:${submissionId}`).digest('hex'),
    applicationId: `SYNTHETIC_APP:${submissionId}`, schemaVersion: 'PARASITE_53',
    runId: 'SYNTHETIC_PORT_TEST'
  };
}

function apiFixture({ appendResponseLost = false, updateResponseLost = false } = {}) {
  const state = {
    headers: [...LEDGER_HEADERS],
    rows: [recordToRow({ ...synthetic('SYNTH_MVP56_PROBE_001'), state: 'PROCESSING', revision: 2, attemptCount: 2, commitMarker: 'PROCESSING:2' })],
    requests: [], writes: 0,
    appendResponseLost, updateResponseLost
  };
  const fetchImpl = async (url, init) => {
    const method = init.method;
    state.requests.push({ method, url: url.replace(/values\/.*/, 'values/<range>') });
    if (method === 'GET') return response({
      range: 'Sheet1!A1:Z3',
      values: [state.headers, ...state.rows]
    });
    if (url.includes(':append')) {
      const body = JSON.parse(init.body);
      state.rows.push([...body.values[0]]);
      state.writes++;
      if (state.appendResponseLost) {
        state.appendResponseLost = false;
        throw new Error('synthetic lost response');
      }
      return response({ updates: { updatedRows: 1 } });
    }
    if (method === 'PUT') {
      const decodedUrl = decodeURIComponent(url);
      const rowNumber = Number(decodedUrl.match(/A(\d+):Z\d+/)?.[1]);
      const index = rowNumber - 2;
      state.rows[index] = [...JSON.parse(init.body).values[0]];
      state.writes++;
      if (state.updateResponseLost) {
        state.updateResponseLost = false;
        throw new Error('synthetic lost response');
      }
      return response({ updatedRows: 1 });
    }
    return response({}, 400);
  };
  const lock = createInProcessReentrantLock();
  const ports = createDevelopmentSheetsV4Ports({
    spreadsheetId: DEVELOPMENT_SPREADSHEET_ID, sheetName: DEVELOPMENT_SHEET_NAME,
    sheetId: 948813136, getAccessToken: async () => 'synthetic-token-not-a-secret',
    fetchImpl, enableWrites: true, lock
  });
  const ledger = () => createDevelopmentSheetsLedger({
    spreadsheetId: DEVELOPMENT_SPREADSHEET_ID, sheetName: DEVELOPMENT_SHEET_NAME,
    ...ports, lock, now: () => '2026-11-29T00:00:00.000Z'
  });
  return { state, ports, lock, ledger };
}

function response(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

test('V4 port reads exact allowlisted range and maps 26-column snapshot', async () => {
  const f = apiFixture();
  const snapshot = await f.ports.readSnapshot({
    spreadsheetId: DEVELOPMENT_SPREADSHEET_ID, sheetName: DEVELOPMENT_SHEET_NAME, range: 'A1:Z1000'
  });
  assert.deepEqual(snapshot.headers, LEDGER_HEADERS);
  assert.equal(snapshot.rows.length, 1);
  assert.equal(snapshot.rows[0][2], 'SYNTH_MVP56_PROBE_001');
  assert.equal(f.state.requests[0].method, 'GET');
  await assert.rejects(f.ports.readSnapshot({
    spreadsheetId: DEVELOPMENT_SPREADSHEET_ID, sheetName: DEVELOPMENT_SHEET_NAME, range: 'A1:Z'
  }), { code: 'SHEETS_V4_READ_RANGE_NOT_ALLOWLISTED' });
});

test('V4 port rejects wrong targets, writes-disabled configuration, header writes and real-looking rows', async () => {
  const f = apiFixture();
  assert.throws(() => createDevelopmentSheetsV4Ports({
    spreadsheetId: 'not-allowlisted', sheetName: DEVELOPMENT_SHEET_NAME, sheetId: 1,
    getAccessToken: async () => 'synthetic-token-not-a-secret', lock: f.lock
  }), { code: 'SHEETS_V4_TARGET_NOT_ALLOWLISTED' });
  const disabled = createDevelopmentSheetsV4Ports({
    spreadsheetId: DEVELOPMENT_SPREADSHEET_ID, sheetName: DEVELOPMENT_SHEET_NAME, sheetId: 948813136,
    getAccessToken: async () => 'synthetic-token-not-a-secret', fetchImpl: async () => response({}), lock: f.lock
  });
  await assert.rejects(disabled.appendRow({ spreadsheetId: DEVELOPMENT_SPREADSHEET_ID, sheetName: DEVELOPMENT_SHEET_NAME, row: recordToRow(synthetic()) }), { code: 'SHEETS_V4_WRITES_DISABLED' });
  await assert.rejects(f.ports.writeHeader(), { code: 'SHEETS_V4_HEADER_WRITE_DISABLED' });
  const nonSynthetic = recordToRow({ ...synthetic('REALISTIC-ID'), submissionId: 'REALISTIC-ID', idempotencyKey: 'TALLY_DEV:REALISTIC-ID' });
  await assert.rejects(f.ports.appendRow({ spreadsheetId: DEVELOPMENT_SPREADSHEET_ID, sheetName: DEVELOPMENT_SHEET_NAME, row: nonSynthetic }), { code: 'SHEETS_V4_SYNTHETIC_ROW_REQUIRED' });
  assert.equal(f.state.writes, 0);
});

test('adapter uses V4 API port for replay, conflict, revision checks and state recovery', async () => {
  const f = apiFixture();
  const ledger = f.ledger();
  assert.equal((await ledger.initialize()).status, 'ALREADY_INITIALIZED');
  const record = synthetic();
  assert.equal((await ledger.createPending(record)).status, 'CREATED');
  assert.equal((await f.ledger().createPending(record)).status, 'IDEMPOTENT_REPLAY');
  assert.equal((await ledger.createPending({ ...record, contentFingerprint: 'a'.repeat(64) })).status, 'CONFLICT');
  assert.equal((await ledger.transition(record.submissionId, 7, 'PROCESSING')).code, 'LEDGER_REVISION_CONFLICT');
  const processing = await ledger.transition(record.submissionId, 1, 'PROCESSING');
  assert.equal(processing.status, 'UPDATED', processing.code);
  assert.equal((await ledger.transition(record.submissionId, 2, 'FAILED', { lastErrorCode: 'SYNTHETIC_TRANSIENT' })).status, 'UPDATED');
  assert.equal((await ledger.transition(record.submissionId, 3, 'PROCESSING', { recoveryAction: 'REREAD_CONFIRMED' })).status, 'UPDATED');
  const final = await f.ledger().find(record.submissionId);
  assert.equal(final.record.state, 'PROCESSING');
  assert.equal(final.record.revision, 4);
  assert.equal(final.record.issuanceEffectCount, 0);
  assert.equal(final.record.accountingEffectCount, 0);
  assert.equal(final.record.notificationEffectCount, 0);
  assert.equal(f.state.rows.length, 2);
  assert.equal(f.state.rows[0][6], 'PROCESSING'); // The pre-existing row remains unchanged.
  assert.equal(f.state.rows[0][7], 2);
  assert.ok(f.state.requests.some(call => call.url.includes('values/<range>')));
});

test('append and update response loss are resolved by reread, then replay is write-free', async () => {
  const f = apiFixture({ appendResponseLost: true, updateResponseLost: true });
  const record = synthetic('SYNTH_MVP56_PORT_LOST_RESPONSE');
  const ledger = f.ledger();
  const created = await ledger.createPending(record);
  assert.equal(created.status, 'PERSISTED_RESPONSE_LOST', created.code);
  assert.equal((await ledger.createPending(record)).status, 'IDEMPOTENT_REPLAY');
  assert.equal((await ledger.transition(record.submissionId, 1, 'PROCESSING')).status, 'PERSISTED_RESPONSE_LOST');
  assert.equal((await ledger.transition(record.submissionId, 1, 'PROCESSING')).code, 'LEDGER_REVISION_CONFLICT');
  assert.equal(f.state.rows.length, 2);
  assert.equal(f.state.writes, 2);
});

test('V4 row update cannot touch existing probe row and compare-and-set checks stored revision', async () => {
  const f = apiFixture();
  const row = recordToRow(synthetic('SYNTH_MVP56_PORT_CAS'));
  await assert.rejects(f.ports.updateRow({
    spreadsheetId: DEVELOPMENT_SPREADSHEET_ID, sheetName: DEVELOPMENT_SHEET_NAME,
    rowIndex: 2, expectedRevision: 2, row
  }), { code: 'SHEETS_V4_ROW_NOT_ALLOWLISTED' });
  await assert.rejects(f.ports.updateRow({
    spreadsheetId: DEVELOPMENT_SPREADSHEET_ID, sheetName: DEVELOPMENT_SHEET_NAME,
    rowIndex: 3, expectedRevision: 1, row
  }), { code: 'SHEETS_V4_COMPARE_AND_SET_FAILED' });
  assert.equal(f.state.writes, 0);
});

test('in-process lock is reentrant for adapter-to-port calls and serializes writers in this process', async () => {
  const lock = createInProcessReentrantLock();
  const events = [];
  await lock.runExclusive(async () => {
    events.push('outer-start');
    await lock.runExclusive(async () => events.push('inner'));
    events.push('outer-end');
  });
  assert.deepEqual(events, ['outer-start', 'inner', 'outer-end']);
  events.length = 0;
  const first = lock.runExclusive(async () => {
    events.push('first-start');
    await new Promise(resolve => setTimeout(resolve, 5));
    events.push('first-end');
  });
  const second = lock.runExclusive(async () => events.push('second'));
  await Promise.all([first, second]);
  assert.deepEqual(events, ['first-start', 'first-end', 'second']);
  assert.equal(typeof lock.runExclusive, 'function');
});

test('authentication failures are reduced to a safe code and never include credential text', async () => {
  const f = apiFixture();
  const noAuth = createDevelopmentSheetsV4Ports({
    spreadsheetId: DEVELOPMENT_SPREADSHEET_ID, sheetName: DEVELOPMENT_SHEET_NAME, sheetId: 948813136,
    getAccessToken: async () => { throw new Error('synthetic-secret-token-value'); },
    fetchImpl: async () => response({}), lock: f.lock
  });
  await assert.rejects(noAuth.readSnapshot({
    spreadsheetId: DEVELOPMENT_SPREADSHEET_ID, sheetName: DEVELOPMENT_SHEET_NAME, range: 'A1:Z1000'
  }), error => error.code === 'SHEETS_V4_AUTH_UNAVAILABLE' && !error.message.includes('synthetic-secret'));
});

test('ADC provider uses the existing default credential context without requesting scopes or logging tokens', async () => {
  const secret = 'synthetic-access-token-that-must-not-be-logged';
  const authCalls = [];
  const client = { getAccessToken: async () => ({ token: secret }) };
  class FakeGoogleAuth {
    constructor(...args) { authCalls.push({ kind: 'construct', args }); }
    async getClient(...args) { authCalls.push({ kind: 'getClient', args }); return client; }
  }
  const provider = createAdcAccessTokenProvider({ GoogleAuthClass: FakeGoogleAuth });
  const token = await provider();
  assert.equal(token, secret);
  assert.deepEqual(authCalls, [{ kind: 'construct', args: [] }, { kind: 'getClient', args: [] }]);
  await assert.rejects(createAdcAccessTokenProvider({
    GoogleAuthClass: class { async getClient() { throw new Error(secret); } }
  })(), error => error.code === 'SHEETS_V4_ADC_AUTH_UNAVAILABLE' && !error.message.includes(secret));
});
