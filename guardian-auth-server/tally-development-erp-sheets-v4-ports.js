'use strict';

// Narrow Google Sheets v4 ports for the isolated MVP 5.6 development ledger.
// Authentication is injected by the caller; this module never reads or stores
// credentials. Writes are disabled unless a caller explicitly opts in.
const {
  DEVELOPMENT_SPREADSHEET_ID,
  DEVELOPMENT_SHEET_NAME,
  LEDGER_HEADERS
} = require('./tally-development-erp-sheets-ledger');
const { AsyncLocalStorage } = require('node:async_hooks');

const API_ROOT = 'https://sheets.googleapis.com/v4/spreadsheets';
const FIRST_MUTABLE_ROW = 3; // Row 2 is the pre-existing probe and is immutable here.

function portError(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

function encodeRange(range) {
  return encodeURIComponent(range).replace(/%21/g, '!');
}

function createInProcessReentrantLock() {
  const context = new AsyncLocalStorage();
  let tail = Promise.resolve();
  return Object.freeze({
    async runExclusive(operation) {
      if (typeof operation !== 'function') throw portError('SHEETS_V4_LOCK_OPERATION_REQUIRED');
      if (context.getStore() === true) return operation();
      let release;
      const previous = tail;
      tail = new Promise(resolve => { release = resolve; });
      await previous;
      try { return await context.run(true, operation); }
      finally { release(); }
    }
  });
}

function createAdcAccessTokenProvider({ GoogleAuthClass } = {}) {
  let clientPromise;
  return async function getAccessToken() {
    try {
      if (!clientPromise) {
        const AuthClass = GoogleAuthClass || require('google-auth-library').GoogleAuth;
        // Deliberately use existing ADC defaults. No scopes, account, or project
        // are supplied here, so this helper cannot request expanded consent.
        const auth = new AuthClass();
        clientPromise = auth.getClient();
      }
      const client = await clientPromise;
      const result = await client.getAccessToken();
      const token = typeof result === 'string' ? result : result?.token;
      if (typeof token !== 'string' || token.length < 20) throw new Error('missing token');
      return token;
    } catch (_) {
      throw portError('SHEETS_V4_ADC_AUTH_UNAVAILABLE');
    }
  };
}

function assertSyntheticRow(row) {
  if (!Array.isArray(row) || row.length !== LEDGER_HEADERS.length ||
      row[0] !== 'DEVELOPMENT_INTAKE_PROBE' || row[1] !== 'TALLY_DEV' ||
      typeof row[2] !== 'string' || !row[2].startsWith('SYNTH_') ||
      row[3] !== `TALLY_DEV:${row[2]}` || row[24] !== false ||
      Number(row[14]) !== 0 || Number(row[15]) !== 0 || Number(row[16]) !== 0) {
    throw portError('SHEETS_V4_SYNTHETIC_ROW_REQUIRED');
  }
}

function createDevelopmentSheetsV4Ports({
  spreadsheetId,
  sheetName,
  sheetId,
  getAccessToken,
  fetchImpl = globalThis.fetch,
  enableWrites = false,
  lock
} = {}) {
  if (spreadsheetId !== DEVELOPMENT_SPREADSHEET_ID || sheetName !== DEVELOPMENT_SHEET_NAME ||
      !Number.isSafeInteger(sheetId) || sheetId < 0) {
    throw portError('SHEETS_V4_TARGET_NOT_ALLOWLISTED');
  }
  if (typeof getAccessToken !== 'function' || typeof fetchImpl !== 'function') {
    throw portError('SHEETS_V4_AUTH_AND_FETCH_REQUIRED');
  }
  if (!lock || typeof lock.runExclusive !== 'function') throw portError('SHEETS_V4_SHARED_LOCK_REQUIRED');

  async function request(method, range, body, options = {}) {
    let token;
    try { token = await getAccessToken(); }
    catch (_) { throw portError('SHEETS_V4_AUTH_UNAVAILABLE'); }
    if (typeof token !== 'string' || token.length < 20) throw portError('SHEETS_V4_AUTH_UNAVAILABLE');
    const suffix = options.append ? ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS'
      : options.update ? '?valueInputOption=RAW' : '';
    const url = `${API_ROOT}/${spreadsheetId}/values/${encodeRange(range)}${suffix}`;
    let response;
    try {
      response = await fetchImpl(url, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(body ? { 'Content-Type': 'application/json' } : {})
        },
        ...(body ? { body: JSON.stringify(body) } : {})
      });
    } catch (_) {
      throw portError('SHEETS_V4_TRANSPORT_ERROR');
    }
    if (!response || !response.ok) throw portError(`SHEETS_V4_HTTP_${response?.status || 'UNKNOWN'}`);
    try { return await response.json(); }
    catch (_) { throw portError('SHEETS_V4_RESPONSE_INVALID'); }
  }

  async function readSnapshot({ spreadsheetId: requestedId, sheetName: requestedName, range } = {}) {
    if (requestedId !== spreadsheetId || requestedName !== sheetName || range !== 'A1:Z1000') {
      throw portError('SHEETS_V4_READ_RANGE_NOT_ALLOWLISTED');
    }
    const result = await request('GET', `${sheetName}!${range}`);
    const values = Array.isArray(result.values) ? result.values : [];
    const headers = values[0] || [];
    return { headers, rows: values.slice(1), returnedRange: result.range || '' };
  }

  async function writeHeader() {
    throw portError('SHEETS_V4_HEADER_WRITE_DISABLED');
  }

  async function appendRow({ spreadsheetId: requestedId, sheetName: requestedName, row } = {}) {
    if (!enableWrites) throw portError('SHEETS_V4_WRITES_DISABLED');
    if (requestedId !== spreadsheetId || requestedName !== sheetName) throw portError('SHEETS_V4_TARGET_NOT_ALLOWLISTED');
    assertSyntheticRow(row);
    return lock.runExclusive(async () => {
      const snapshot = await readSnapshot({ spreadsheetId, sheetName, range: 'A1:Z1000' });
      if (snapshot.rows.some(existing => existing[2] === row[2] || existing[3] === row[3])) {
        throw portError('SHEETS_V4_DUPLICATE_SYNTHETIC_KEY');
      }
      return request('POST', `${sheetName}!A3:Z1000`, {
        majorDimension: 'ROWS', values: [row]
      }, { append: true });
    });
  }

  async function updateRow({ spreadsheetId: requestedId, sheetName: requestedName, rowIndex, row, expectedRevision } = {}) {
    if (!enableWrites) throw portError('SHEETS_V4_WRITES_DISABLED');
    if (requestedId !== spreadsheetId || requestedName !== sheetName ||
        !Number.isSafeInteger(rowIndex) || rowIndex < FIRST_MUTABLE_ROW ||
        !Number.isSafeInteger(expectedRevision) || expectedRevision < 1) {
      throw portError('SHEETS_V4_ROW_NOT_ALLOWLISTED');
    }
    assertSyntheticRow(row);
    const range = `${sheetName}!A${rowIndex}:Z${rowIndex}`;
    return lock.runExclusive(async () => {
      const snapshot = await readSnapshot({ spreadsheetId, sheetName, range: 'A1:Z1000' });
      const existing = snapshot.rows[rowIndex - 2];
      if (!existing || existing[2] !== row[2] || Number(existing[7]) !== expectedRevision) {
        throw portError('SHEETS_V4_COMPARE_AND_SET_FAILED');
      }
      return request('PUT', range, { majorDimension: 'ROWS', values: [row] }, { update: true });
    });
  }

  return Object.freeze({ readSnapshot, writeHeader, appendRow, updateRow });
}

module.exports = {
  API_ROOT, FIRST_MUTABLE_ROW, createInProcessReentrantLock,
  createAdcAccessTokenProvider, createDevelopmentSheetsV4Ports
};
