'use strict';

// Read-only DEV payment review snapshot. This module intentionally exposes
// no update/append methods and cannot authorize payment or pass issuance.
const {DEV_SPREADSHEET_ID} = require('./tally-payment-link-preflight');
const {SHEET_NAME, HEADERS} = require('./tally-payment-link-writer');
const RANGE = "'DEV_ID_연결검토'!A1:I1000";
const API_ROOT = 'https://sheets.googleapis.com/v4/spreadsheets';
function createDevPaymentReviewReadPort({spreadsheetId, getAccessToken, fetchImpl}={}) {
  if (spreadsheetId !== DEV_SPREADSHEET_ID || typeof getAccessToken !== 'function' ||
      typeof fetchImpl !== 'function') throw Error('DEV_REVIEW_READ_PORT_NOT_CONFIGURED');
  async function readSnapshot() {
    const token = await getAccessToken();
    if (typeof token !== 'string' || token.length < 20) throw Error('DEV_REVIEW_AUTH_UNAVAILABLE');
    const url = API_ROOT+'/'+DEV_SPREADSHEET_ID+'/values/'+encodeURIComponent(RANGE);
    const response = await fetchImpl(url,{method:'GET',headers:{Authorization:'Bearer '+token}});
    if (!response?.ok) throw Error('DEV_REVIEW_READ_FAILED');
    const payload = await response.json();
    const values = payload?.values;
    if (!Array.isArray(values) || !Array.isArray(values[0]) ||
        !HEADERS.every((header,i)=>values[0][i]===header) ||
        values[0].length !== HEADERS.length) throw Error('DEV_REVIEW_SCHEMA_MISMATCH');
    const rows=values.slice(1);
    if (rows.some(row=>!Array.isArray(row)||row.length>HEADERS.length))
      throw Error('DEV_REVIEW_ROWS_INVALID');
    return {headers:[...HEADERS],rows};
  }
  return Object.freeze({readSnapshot,spreadsheetId:DEV_SPREADSHEET_ID,sheetName:SHEET_NAME});
}
module.exports={RANGE,createDevPaymentReviewReadPort};
