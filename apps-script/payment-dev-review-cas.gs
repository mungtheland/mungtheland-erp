'use strict';

/**
 * Apps Script-bound DEV-only row CAS. Deploy inside ONE Apps Script project;
 * all writers for DEV_ID_연결검토 must use this same ScriptLock.
 * This is not an HTTP endpoint and intentionally has no doPost or token handling.
 * Call only from an already authenticated, trusted server-side bridge.
 */
const PAYMENT_DEV_SHEET_ID = '1bnBBzAEOKxk_YnSKKMpCL5iBYLT9-I8Op51N8W37Z2k';
const PAYMENT_DEV_TAB = 'DEV_ID_연결검토';
const PAYMENT_DEV_HEADERS = [
  'sourceSubmissionId','paymentRequestId','applicationId','contractId',
  'productId','catalogVersion','linkStatus','reviewReason','updatedAtServer'
];
function paymentDevCasRow_(request) {
  if (!request || request.spreadsheetId !== PAYMENT_DEV_SHEET_ID ||
      request.sheetName !== PAYMENT_DEV_TAB ||
      !Number.isSafeInteger(request.rowIndex) || request.rowIndex < 2 ||
      request.rowIndex > 1000 ||
      !Array.isArray(request.expected) || request.expected.length !== 9 ||
      !Array.isArray(request.row) || request.row.length !== 9 ||
      !request.expected.every(x => typeof x === 'string') ||
      !request.row.every(x => typeof x === 'string'))
    throw new Error('DEV_PAYMENT_CAS_INPUT_INVALID');
  if (!/^[A-Za-z0-9._:-]{1,160}$/.test(request.expected[0]) ||
      request.row[0] !== request.expected[0] ||
      request.expected[6] !== 'NEEDS_REVIEW' ||
      request.row[6] !== 'LINKED' ||
      request.expected[2] || request.expected[3] ||
      !/^[A-Za-z0-9._:-]{1,160}$/.test(request.row[2]) ||
      !/^[A-Za-z0-9._:-]{1,160}$/.test(request.row[3]) ||
      request.row[1] !== request.expected[1] ||
      request.row[4] !== request.expected[4] ||
      request.row[5] !== request.expected[5] ||
      request.row[7] !== '' ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(request.row[8]))
    throw new Error('DEV_PAYMENT_CAS_TRANSITION_INVALID');
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error('DEV_PAYMENT_CAS_LOCK_UNAVAILABLE');
  try {
    const book = SpreadsheetApp.openById(PAYMENT_DEV_SHEET_ID);
    const sheet = book.getSheetByName(PAYMENT_DEV_TAB);
    if (!sheet) throw new Error('DEV_PAYMENT_CAS_SHEET_MISSING');
    const header = sheet.getRange(1,1,1,9).getValues()[0].map(x=>String(x ?? ''));
    if (JSON.stringify(header) !== JSON.stringify(PAYMENT_DEV_HEADERS))
      throw new Error('DEV_PAYMENT_CAS_SCHEMA_MISMATCH');
    const actual = sheet.getRange(request.rowIndex,1,1,9).getValues()[0].map(x=>String(x ?? ''));
    if (JSON.stringify(actual) !== JSON.stringify(request.expected)) return false;
    const last = sheet.getLastRow();
    if (last > 1000) throw new Error('DEV_PAYMENT_CAS_SCAN_LIMIT');
    if (last >= 2) {
      const rows=sheet.getRange(2,1,last-1,9).getValues();
      let sameSubmission=0;
      for (let i=0;i<rows.length;i++) {
        const row=rows[i];
        if (String(row[0] ?? '')===request.expected[0]) sameSubmission++;
        if (i+2!==request.rowIndex &&
            (String(row[2] ?? '')===request.row[2] ||
             String(row[3] ?? '')===request.row[3]))
          throw new Error('DEV_PAYMENT_CAS_DUPLICATE_ERP_ID');
      }
      if (sameSubmission!==1) throw new Error('DEV_PAYMENT_CAS_DUPLICATE_SUBMISSION');
    }
    sheet.getRange(request.rowIndex,1,1,9).setValues([request.row]);
    SpreadsheetApp.flush();
    return true;
  } finally { lock.releaseLock(); }
}


/**
 * Non-mutating deployment smoke test. Run manually in Apps Script editor
 * after deploying this file; no ERP identifiers are invented or changed.
 * Throws on unexpected schema, duplicate submission or unexpected row state.
 */
function paymentDevReviewReadinessCheck() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error('DEV_PAYMENT_READINESS_LOCK_UNAVAILABLE');
  try {
    const sheet = SpreadsheetApp.openById(PAYMENT_DEV_SHEET_ID).getSheetByName(PAYMENT_DEV_TAB);
    if (!sheet) throw new Error('DEV_PAYMENT_READINESS_SHEET_MISSING');
    const header = sheet.getRange(1,1,1,9).getValues()[0].map(x=>String(x ?? ''));
    if (JSON.stringify(header)!==JSON.stringify(PAYMENT_DEV_HEADERS))
      throw new Error('DEV_PAYMENT_READINESS_SCHEMA_MISMATCH');
    const last = sheet.getLastRow();
    if (last < 2 || last > 1000) throw new Error('DEV_PAYMENT_READINESS_ROW_COUNT_INVALID');
    const rows = sheet.getRange(2,1,last-1,9).getValues();
    const target = rows.filter(row=>String(row[0] ?? '')==='xVG4R95');
    if (target.length!==1) throw new Error('DEV_PAYMENT_READINESS_SUBMISSION_NOT_UNIQUE');
    const row=target[0];
    if (String(row[6] ?? '')!=='NEEDS_REVIEW' ||
        String(row[2] ?? '')!=='' || String(row[3] ?? '')!=='')
      throw new Error('DEV_PAYMENT_READINESS_EXPECTED_REVIEW_STATE_MISSING');
    return {status:'READ_ONLY_READY',sheetName:PAYMENT_DEV_TAB,
      submissionId:'xVG4R95',linkStatus:'NEEDS_REVIEW',
      writes:0,paymentEligible:false};
  } finally {lock.releaseLock();}
}
