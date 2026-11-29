'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { HEADER_MANIFEST } = require('./tally-admission-sheets.manifest');
const {
  LEGACY_51, PARASITE_53, detectTallySheetsSchema,
  normalizeTallySheetsRow, diagnoseTallySheetsRow
} = require('./tally-admission-schemas');

const expectedDifferences = new Set([5, 9, 13]);
const syntheticRow = length => Array.from({ length }, (_, index) => `SYNTHETIC-${index + 1}`);

test('LEGACY_51 exactly preserves the original 51-column manifest', () => {
  assert.equal(LEGACY_51.columnCount, 51);
  assert.deepEqual(LEGACY_51.headers, HEADER_MANIFEST.headers);
  assert.equal(detectTallySheetsSchema(HEADER_MANIFEST.headers).version, 'LEGACY_51');
});

test('PARASITE_53 is exact, versioned, and keeps only the three reviewed wording differences', () => {
  assert.equal(PARASITE_53.columnCount, 53);
  assert.equal(PARASITE_53.headers[5], '비상연락처를 입력해 주세요');
  assert.equal(PARASITE_53.headers[9], '반려견 생년월일(모르는 경우 추정)을 입력해 주세요.');
  assert.equal(PARASITE_53.headers[13], '반려견 색상을 입력해 주세요.');
  assert.match(PARASITE_53.headers[36], /기생충/);
  assert.match(PARASITE_53.headers[37], /제품명.*투여일/);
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
    assert.equal(diagnostic.parasitePrevention, schema.version === 'LEGACY_51'
      ? 'NOT_COLLECTED_IN_SCHEMA' : 'PRESENT_OR_EMPTY_VALUE_NOT_INTERPRETED');
  }
});

test('row width mismatch is rejected and no reader or writer is exposed', () => {
  assert.throws(() => normalizeTallySheetsRow(LEGACY_51.headers, syntheticRow(53)), { code: 'TALLY_SHEETS_ROW_WIDTH_MISMATCH' });
  assert.throws(() => normalizeTallySheetsRow(PARASITE_53.headers, syntheticRow(51)), { code: 'TALLY_SHEETS_ROW_WIDTH_MISMATCH' });
  assert.equal(Object.hasOwn(require('./tally-admission-schemas'), 'reader'), false);
  assert.equal(Object.hasOwn(require('./tally-admission-schemas'), 'write'), false);
});
