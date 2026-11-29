'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { HEADER_MANIFEST } = require('./tally-admission-sheets.manifest');
const {
  LEGACY_51, PARASITE_53, detectTallySheetsSchema,
  normalizeTallySheetsRow, diagnoseTallySheetsRow,
  validateTallySheetsConnection, SHEET_CONNECTIONS, classifySignatureEvidence
} = require('./tally-admission-schemas');

const expectedDifferences = new Set([5, 9, 13]);
const syntheticRow = length => Array.from({ length }, (_, index) => `SYNTHETIC-${index + 1}`);
const SHEET_CONNECTIONS_ORIGINAL_ID = SHEET_CONNECTIONS.find(connection => connection.key === 'ORIGINAL_SOURCE').spreadsheetId;
const SHEET_CONNECTIONS_DEVELOPMENT_ID = SHEET_CONNECTIONS.find(connection => connection.key === 'DEVELOPMENT_VALIDATION').spreadsheetId;

test('LEGACY_51 exactly preserves the original 51-column manifest', () => {
  assert.equal(LEGACY_51.columnCount, 51);
  assert.deepEqual(LEGACY_51.headers, HEADER_MANIFEST.headers);
  assert.equal(Object.hasOwn(LEGACY_51, 'spreadsheetId'), false);
  assert.equal(detectTallySheetsSchema(HEADER_MANIFEST.headers).version, 'LEGACY_51');
});

test('PARASITE_53 is exact, versioned, and keeps only the three reviewed wording differences', () => {
  assert.equal(PARASITE_53.columnCount, 53);
  assert.equal(PARASITE_53.headers[5], '비상연락처를 입력해 주세요');
  assert.equal(PARASITE_53.headers[9], '반려견 생년월일(모르는 경우 추정)을 입력해 주세요.');
  assert.equal(PARASITE_53.headers[13], '반려견 색상을 입력해 주세요.');
  assert.match(PARASITE_53.headers[36], /기생충/);
  assert.match(PARASITE_53.headers[37], /제품명.*투여일/);
  assert.equal(Object.hasOwn(PARASITE_53, 'spreadsheetId'), false);
  assert.equal(detectTallySheetsSchema(PARASITE_53.headers).version, 'PARASITE_53');
  for (let index = 0; index < 36; index++) {
    if (!expectedDifferences.has(index)) assert.equal(PARASITE_53.headers[index], HEADER_MANIFEST.headers[index]);
  }
  for (let oldIndex = 36; oldIndex < 51; oldIndex++) {
    assert.equal(PARASITE_53.headers[oldIndex + 2], HEADER_MANIFEST.headers[oldIndex]);
  }
});

test('unknown, partial, duplicate, reordered, missing, and extra-column schemas fail closed', () => {
  const expectUnknown = headers => assert.throws(() => detectTallySheetsSchema(headers), { code: 'TALLY_SHEETS_SCHEMA_UNKNOWN' });
  const wording = [...PARASITE_53.headers]; wording[5] = `${wording[5]} `; expectUnknown(wording);
  const reordered = [...PARASITE_53.headers]; [reordered[0], reordered[1]] = [reordered[1], reordered[0]]; expectUnknown(reordered);
  const duplicate = [...PARASITE_53.headers]; duplicate[1] = duplicate[0]; expectUnknown(duplicate);
  expectUnknown(PARASITE_53.headers.slice(0, 52));
  expectUnknown([...PARASITE_53.headers, 'UNEXPECTED SYNTHETIC HEADER']);
  expectUnknown([...HEADER_MANIFEST.headers.slice(0, 5), 'PARTIAL SYNTHETIC MIX', ...HEADER_MANIFEST.headers.slice(6)]);
});

test('legacy parasite fields are NOT_COLLECTED_IN_SCHEMA, distinct from blank or negative answers', () => {
  const normalized = normalizeTallySheetsRow(LEGACY_51.headers, syntheticRow(51));
  assert.deepEqual(normalized.parasitePrevention, {
    collectionStatus: 'NOT_COLLECTED_IN_SCHEMA', preventionStatus: null, medicationAndDate: null,
    parsedProductName: null, parsedLastAdministrationDate: null, parsingStatus: 'NOT_APPLICABLE'
  });
  const row53 = syntheticRow(53); row53[36] = '예방하지 않음'; row53[37] = '';
  const parasite = normalizeTallySheetsRow(PARASITE_53.headers, row53).parasitePrevention;
  assert.equal(parasite.collectionStatus, 'COLLECTED');
  assert.equal(parasite.preventionStatus, '예방하지 않음');
  assert.equal(parasite.medicationAndDate, '');
  assert.equal(parasite.parsingStatus, 'PENDING_VERIFICATION');
});

test('53-column free text is preserved verbatim and never auto-split into product/date', () => {
  const row = syntheticRow(53);
  row[37] = 'SYNTHETIC-MEDICATION / SYNTHETIC-DATE';
  const normalized = normalizeTallySheetsRow(PARASITE_53.headers, row);
  assert.equal(normalized.parasitePrevention.medicationAndDate, row[37]);
  assert.equal(normalized.parasitePrevention.parsedProductName, null);
  assert.equal(normalized.parasitePrevention.parsedLastAdministrationDate, null);
});

test('all five consent pairs remain independent and unaccepted in both schemas', () => {
  for (const schema of [LEGACY_51, PARASITE_53]) {
    const row = syntheticRow(schema.columnCount);
    const normalized = normalizeTallySheetsRow(schema.headers, row);
    assert.deepEqual(Object.keys(normalized.consents), [
      'contractTerms', 'incidentLiability', 'truthfulSafetyDisclosure', 'emergencyCare', 'personalDataUse'
    ]);
    for (const consent of Object.values(normalized.consents)) {
      assert.equal(consent.accepted, null);
      assert.equal(consent.meaning, 'PENDING_VERIFICATION');
    }
  }
});

test('photo-video decline is retained without affecting approval; signature reference stays private in diagnostics', () => {
  const row = syntheticRow(53);
  row[50] = '동의하지 않음';
  row[51] = 'SYNTHETIC-PRIVATE-SIGNATURE-REFERENCE';
  row[52] = 'SYNTHETIC-PRIVATE-SIGNER';
  const normalized = normalizeTallySheetsRow(PARASITE_53.headers, row);
  assert.equal(normalized.photoVideoConsent.response, '동의하지 않음');
  assert.equal(normalized.photoVideoConsent.accepted, null);
  assert.equal(normalized.photoVideoConsent.approvalImpact, 'NONE');
  const diagnostic = JSON.stringify(diagnoseTallySheetsRow(PARASITE_53.headers, row));
  assert.equal(diagnostic.includes(row[51]), false);
  assert.equal(diagnostic.includes(row[52]), false);
  assert.equal(JSON.parse(diagnostic).signatureReference.format, 'NON_URL_STRING');
  assert.equal(JSON.parse(diagnostic).photoVideoConsent.sampleDeclineTokenMatched, true);
});

test('diagnostics classify each consent response type without exposing tokens or verifying meaning', () => {
  const row = syntheticRow(53);
  row[40] = 'SYNTHETIC-STATEMENT';
  row[41] = 'TEST';
  row[43] = '';
  const diagnostic = diagnoseTallySheetsRow(PARASITE_53.headers, row);
  assert.deepEqual(diagnostic.consentGroups[0], {
    id: 'contractTerms', statement: 'PRESENT', response: 'PRESENT', responseType: 'STRING',
    accepted: null, meaning: 'MEANING_UNVERIFIED'
  });
  assert.equal(diagnostic.consentGroups[1].response, 'EMPTY');
  assert.equal(diagnostic.consentGroups[1].meaning, 'MEANING_UNVERIFIED');
  const json = JSON.stringify(diagnostic);
  assert.equal(json.includes('SYNTHETIC-STATEMENT'), false);
  assert.equal(json.includes('TEST'), false);
});

test('signature evidence reports format and query flags without URL access or reference exposure', () => {
  const privateReference = 'https://synthetic.invalid/sign?access_token=PRIVATE&expires=123';
  const observed = classifySignatureEvidence(privateReference);
  assert.deepEqual(observed, {
    format: 'HTTPS_URL', signedAccessParameterPresent: true, expiryRelatedParameterPresent: true,
    urlAccessed: false, retention: 'UNVERIFIED', validity: 'NOT_VERIFIED'
  });
  assert.deepEqual(classifySignatureEvidence(''), {
    format: 'EMPTY', signedAccessParameterPresent: null, expiryRelatedParameterPresent: null,
    urlAccessed: false, retention: 'UNVERIFIED', validity: 'NOT_VERIFIED'
  });
  assert.equal(classifySignatureEvidence('https://[malformed').format, 'HTTPS_SCHEME_MALFORMED_URL');
  assert.equal(classifySignatureEvidence(123).format, 'OTHER_TYPE');
  assert.equal(classifySignatureEvidence('', true).format, 'NOT_RETURNED_TRAILING_CELL');
  assert.equal(JSON.stringify(observed).includes('PRIVATE'), false);
});

test('diagnostics reveal only field statuses and never raw response values', () => {
  for (const schema of [LEGACY_51, PARASITE_53]) {
    const row = syntheticRow(schema.columnCount);
    const diagnostic = diagnoseTallySheetsRow(schema.headers, row);
    const json = JSON.stringify(diagnostic);
    for (const value of row) assert.equal(json.includes(value), false);
    assert.equal(diagnostic.schemaVersion, schema.version);
    assert.equal(diagnostic.consentGroups.length, 5);
    assert.equal(diagnostic.signatureReference.presence, 'PRESENT');
    assert.deepEqual(diagnostic.parasitePrevention, schema.version === 'LEGACY_51'
      ? 'NOT_COLLECTED_IN_SCHEMA'
      : { status: 'COLLECTED', preventionStatus: 'PRESENT', medicationAndDate: 'PRESENT' });
    assert.equal(diagnostic.conditionalDetails.length, 11);
    assert(diagnostic.conditionalDetails.every(item => item.displayState === 'UNVERIFIED_FROM_SHEETS_VALUES'));
  }
});

test('row width mismatch is rejected and no reader or writer is exposed', () => {
  assert.throws(() => normalizeTallySheetsRow(LEGACY_51.headers, syntheticRow(52)), { code: 'TALLY_SHEETS_ROW_WIDTH_MISMATCH' });
  assert.throws(() => normalizeTallySheetsRow(PARASITE_53.headers, syntheticRow(54)), { code: 'TALLY_SHEETS_ROW_WIDTH_MISMATCH' });
  assert.throws(() => normalizeTallySheetsRow(LEGACY_51.headers, 'not an array'), { code: 'TALLY_SHEETS_ROW_WIDTH_MISMATCH' });
  assert.throws(() => normalizeTallySheetsRow(PARASITE_53.headers, null), { code: 'TALLY_SHEETS_ROW_WIDTH_MISMATCH' });
  assert.throws(() => diagnoseTallySheetsRow(LEGACY_51.headers, syntheticRow(52)), { code: 'TALLY_SHEETS_ROW_WIDTH_MISMATCH' });
  assert.throws(() => diagnoseTallySheetsRow(PARASITE_53.headers, syntheticRow(54)), { code: 'TALLY_SHEETS_ROW_WIDTH_MISMATCH' });
  assert.throws(() => diagnoseTallySheetsRow(LEGACY_51.headers, 'not an array'), { code: 'TALLY_SHEETS_ROW_WIDTH_MISMATCH' });
  assert.throws(() => diagnoseTallySheetsRow(PARASITE_53.headers, null), { code: 'TALLY_SHEETS_ROW_WIDTH_MISMATCH' });
  assert.equal(Object.hasOwn(require('./tally-admission-schemas'), 'reader'), false);
  assert.equal(Object.hasOwn(require('./tally-admission-schemas'), 'write'), false);
});

for (const schema of [LEGACY_51, PARASITE_53]) {
  test(`${schema.version} diagnostics distinguish an omitted consent response from an actual blank`, () => {
    const consentStart = schema.version === 'LEGACY_51' ? 38 : 40;
    const row = syntheticRow(consentStart + 1);
    const diagnostic = diagnoseTallySheetsRow(schema.headers, row);
    assert.equal(diagnostic.consentGroups[0].statement, 'PRESENT');
    assert.equal(diagnostic.consentGroups[0].response, 'NOT_RETURNED_TRAILING_CELL');
    assert.equal(diagnostic.consentGroups[0].responseType, 'NOT_RETURNED_TRAILING_CELL');
    assert.equal(diagnostic.consentGroups[0].meaning, 'MEANING_UNVERIFIED');
  });

  test(`${schema.version} normalization preserves exact and internal blank-cell positions`, () => {
    const row = syntheticRow(schema.columnCount); row[5] = '';
    const before = [...row];
    const normalized = normalizeTallySheetsRow(schema.headers, row);
    assert.equal(normalized.normalizedRow.length, schema.columnCount);
    assert.equal(Object.keys(normalized.fields).length, schema.columnCount);
    assert.equal(normalized.rowCoverage.returnedCellCount, schema.columnCount);
    assert.equal(normalized.rowCoverage.paddedTrailingCellCount, 0);
    assert.equal(normalized.normalizedRow[5], '');
    assert.deepEqual(row, before);
  });

  test(`${schema.version} pads one and multiple omitted trailing cells without shifting values`, () => {
    for (const omitted of [1, 4]) {
      const row = syntheticRow(schema.columnCount - omitted);
      const before = [...row];
      const normalized = normalizeTallySheetsRow(schema.headers, row);
      assert.equal(normalized.normalizedRow.length, schema.columnCount);
      assert.equal(Object.keys(normalized.fields).length, schema.columnCount);
      assert.deepEqual(normalized.normalizedRow.slice(0, row.length), before);
      assert.deepEqual(normalized.normalizedRow.slice(row.length), Array(omitted).fill(''));
      assert.deepEqual(normalized.rowCoverage, {
        returnedCellCount: row.length,
        normalizedColumnCount: schema.columnCount,
        paddedTrailingCellCount: omitted,
        trailingCellEvidence: 'OMITTED_BY_API_NOT_CONFIRMED_EMPTY'
      });
      assert.deepEqual(row, before);
    }
  });

  test(`${schema.version} diagnostic distinguishes returned blanks from omitted trailing cells`, () => {
    const row = syntheticRow(schema.columnCount - 2);
    row[3] = '';
    const diagnostic = diagnoseTallySheetsRow(schema.headers, row);
    assert.equal(diagnostic.rowCoverage.returnedCellCount, schema.columnCount - 2);
    assert.equal(diagnostic.rowCoverage.paddedTrailingCellCount, 2);
    assert.equal(diagnostic.rowCoverage.trailingCellEvidence, 'OMITTED_BY_API_NOT_CONFIRMED_EMPTY');
    assert.equal(diagnostic.cellStatuses[3], 'EMPTY');
    assert.equal(diagnostic.cellStatuses[schema.columnCount - 2], 'NOT_RETURNED_TRAILING_CELL');
    assert.equal(diagnostic.cellStatuses[schema.columnCount - 1], 'NOT_RETURNED_TRAILING_CELL');
    assert.equal(diagnostic.signatureReference.presence, 'NOT_RETURNED_TRAILING_CELL');
  });
}

test('connection target and schema are validated independently and operational processing stays blocked', () => {
  const original = validateTallySheetsConnection({ spreadsheetId: SHEET_CONNECTIONS_ORIGINAL_ID, headers: LEGACY_51.headers });
  assert.equal(original.connection.status, 'TARGET_MATCHED');
  assert.equal(original.connection.role, 'ORIGINAL_SOURCE_READ_ONLY');
  assert.deepEqual(original.schema, { status: 'MATCHED', version: 'LEGACY_51', columnCount: 51 });
  assert.equal(original.operationalProcessing.status, 'BLOCKED');

  const development = validateTallySheetsConnection({ spreadsheetId: SHEET_CONNECTIONS_DEVELOPMENT_ID, headers: PARASITE_53.headers });
  assert.equal(development.connection.status, 'TARGET_MATCHED');
  assert.equal(development.connection.role, 'DEVELOPMENT_ONLY_NOT_OPERATIONAL');
  assert.deepEqual(development.schema, { status: 'MATCHED', version: 'PARASITE_53', columnCount: 53 });
  assert.equal(development.operationalProcessing.status, 'BLOCKED');
});

test('unknown IDs and ID/schema mismatches never auto-switch connection or schema', () => {
  const wrongId = validateTallySheetsConnection({ spreadsheetId: 'SYNTHETIC-UNAPPROVED-SHEET', headers: PARASITE_53.headers });
  assert.equal(wrongId.connection.status, 'UNAPPROVED_SPREADSHEET');
  assert.equal(wrongId.schema.version, 'PARASITE_53');

  const sourceWith53 = validateTallySheetsConnection({ spreadsheetId: SHEET_CONNECTIONS_ORIGINAL_ID, headers: PARASITE_53.headers });
  assert.equal(sourceWith53.connection.status, 'SCHEMA_NOT_ALLOWED_FOR_TARGET');
  assert.equal(sourceWith53.schema.version, 'PARASITE_53');

  const developmentWith51 = validateTallySheetsConnection({ spreadsheetId: SHEET_CONNECTIONS_DEVELOPMENT_ID, headers: LEGACY_51.headers });
  assert.equal(developmentWith51.connection.status, 'SCHEMA_NOT_ALLOWED_FOR_TARGET');
  assert.equal(developmentWith51.schema.version, 'LEGACY_51');

  const validIdWrongHeaders = validateTallySheetsConnection({
    spreadsheetId: SHEET_CONNECTIONS_DEVELOPMENT_ID,
    headers: [...PARASITE_53.headers.slice(0, 52), 'SYNTHETIC-UNKNOWN-HEADER']
  });
  assert.equal(validIdWrongHeaders.connection.status, 'TARGET_MATCHED');
  assert.deepEqual(validIdWrongHeaders.schema, { status: 'UNKNOWN', code: 'TALLY_SHEETS_SCHEMA_UNKNOWN' });
});
