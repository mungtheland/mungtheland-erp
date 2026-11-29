'use strict';

const { HEADER_MANIFEST } = require('./tally-admission-sheets.manifest');

const LEGACY_51 = makeSchema({
  version: 'LEGACY_51',
  headers: HEADER_MANIFEST.headers,
  candidates: HEADER_MANIFEST.columns.map(column => column.erpCandidate),
  parasiteMode: 'NOT_COLLECTED_IN_SCHEMA'
});

const parasite53Headers = [...HEADER_MANIFEST.headers];
parasite53Headers[5] = '비상연락처를 입력해 주세요';
parasite53Headers[9] = '반려견 생년월일(모르는 경우 추정)을 입력해 주세요.';
parasite53Headers[13] = '반려견 색상을 입력해 주세요.';
parasite53Headers.splice(36, 0,
  '반려견의 내부기생충(심장사상충·장내 기생충 등) 및 외부기생충(진드기·벼룩 등) 예방약을 정기적으로 투여하고 있나요?',
  '현재 사용 중인 기생충 예방약의 제품명과 마지막 투여일을 입력해 주세요.');

const parasite53Candidates = [
  ...LEGACY_51.candidates.slice(0, 36),
  'parasitePreventionStatus', 'parasiteMedicationAndDate',
  ...LEGACY_51.candidates.slice(36)
];

const PARASITE_53 = makeSchema({
  version: 'PARASITE_53',
  headers: parasite53Headers,
  candidates: parasite53Candidates,
  parasiteMode: 'COLLECTED'
});

const SCHEMAS = Object.freeze([LEGACY_51, PARASITE_53]);
const SHEET_CONNECTIONS = Object.freeze([
  Object.freeze({
    key: 'ORIGINAL_SOURCE', spreadsheetId: HEADER_MANIFEST.spreadsheetId,
    role: 'ORIGINAL_SOURCE_READ_ONLY', allowedSchemaVersions: Object.freeze(['LEGACY_51'])
  }),
  Object.freeze({
    key: 'DEVELOPMENT_VALIDATION', spreadsheetId: '1E0HjSRuAkiX1MNJBCllhewOH1kJ8pxHRHbVpccBFHnk',
    role: 'DEVELOPMENT_ONLY_NOT_OPERATIONAL', allowedSchemaVersions: Object.freeze(['PARASITE_53'])
  })
]);
const CONSENT_GROUP_IDS = Object.freeze([
  'contractTerms', 'incidentLiability', 'truthfulSafetyDisclosure', 'emergencyCare', 'personalDataUse'
]);
const CONDITIONAL_COLUMN_PAIRS = Object.freeze([
  Object.freeze([16, 17]), Object.freeze([18, 19]), Object.freeze([21, 22]),
  Object.freeze([24, 25]), Object.freeze([26, 27]), Object.freeze([28, 29]),
  Object.freeze([30, 31]), Object.freeze([32, 33]), Object.freeze([34, 35]),
  Object.freeze([39, 40]), Object.freeze([37, 38])
]);

function makeSchema({ version, headers, candidates, parasiteMode }) {
  if (headers.length !== candidates.length || new Set(headers).size !== headers.length ||
      headers.some(header => typeof header !== 'string' || !header)) {
    throw new Error('TALLY_SHEETS_SCHEMA_DEFINITION_INVALID');
  }
  return Object.freeze({
    version, tabName: '시트1', columnCount: headers.length,
    headers: Object.freeze([...headers]), candidates: Object.freeze([...candidates]), parasiteMode
  });
}

function detectTallySheetsSchema(headers) {
  if (!Array.isArray(headers)) throw schemaError('TALLY_SHEETS_SCHEMA_UNKNOWN');
  const matches = SCHEMAS.filter(schema => headers.length === schema.columnCount &&
    headers.every((header, index) => header === schema.headers[index]));
  if (matches.length !== 1) throw schemaError('TALLY_SHEETS_SCHEMA_UNKNOWN');
  return matches[0];
}

function validateTallySheetsConnection({ spreadsheetId, headers } = {}) {
  let schemaResult;
  try {
    const schema = detectTallySheetsSchema(headers);
    schemaResult = Object.freeze({ status: 'MATCHED', version: schema.version, columnCount: schema.columnCount });
  } catch (_) {
    schemaResult = Object.freeze({ status: 'UNKNOWN', code: 'TALLY_SHEETS_SCHEMA_UNKNOWN' });
  }

  const connection = SHEET_CONNECTIONS.find(item => item.spreadsheetId === spreadsheetId);
  let connectionResult;
  if (!connection) {
    connectionResult = Object.freeze({ status: 'UNAPPROVED_SPREADSHEET', role: null });
  } else if (schemaResult.status === 'MATCHED' && !connection.allowedSchemaVersions.includes(schemaResult.version)) {
    connectionResult = Object.freeze({
      status: 'SCHEMA_NOT_ALLOWED_FOR_TARGET', role: connection.role,
      targetKey: connection.key, allowedSchemaVersions: connection.allowedSchemaVersions
    });
  } else {
    connectionResult = Object.freeze({
      status: 'TARGET_MATCHED', role: connection.role, targetKey: connection.key,
      allowedSchemaVersions: connection.allowedSchemaVersions
    });
  }
  return Object.freeze({
    connection: connectionResult,
    schema: schemaResult,
    operationalProcessing: Object.freeze({ status: 'BLOCKED', reason: 'OPERATIONAL_INTAKE_NOT_ENABLED' })
  });
}

function normalizeTallySheetsRow(headers, row) {
  const schema = detectTallySheetsSchema(headers);
  if (!Array.isArray(row) || row.length > schema.columnCount) {
    throw schemaError('TALLY_SHEETS_ROW_WIDTH_MISMATCH');
  }
  const returnedCellCount = row.length;
  const normalizedRow = [...row, ...Array(schema.columnCount - row.length).fill('')];

  const fields = Object.fromEntries(schema.candidates.map((field, index) => [field, normalizedRow[index] ?? '']));
  const parasites = schema.parasiteMode === 'NOT_COLLECTED_IN_SCHEMA'
    ? Object.freeze({
      collectionStatus: 'NOT_COLLECTED_IN_SCHEMA', preventionStatus: null, medicationAndDate: null,
      parsedProductName: null, parsedLastAdministrationDate: null, parsingStatus: 'NOT_APPLICABLE'
    })
    : Object.freeze({
      collectionStatus: 'COLLECTED', preventionStatus: fields.parasitePreventionStatus,
      medicationAndDate: fields.parasiteMedicationAndDate,
      parsedProductName: null, parsedLastAdministrationDate: null,
      parsingStatus: 'PENDING_VERIFICATION'
    });

  const consents = Object.freeze(Object.fromEntries(CONSENT_GROUP_IDS.map((id, index) => {
    const firstColumn = schema.version === 'LEGACY_51' ? 38 + index * 2 : 40 + index * 2;
    return [id, Object.freeze({
      statementCandidate: normalizedRow[firstColumn] ?? '', responseCandidate: normalizedRow[firstColumn + 1] ?? '',
      accepted: null, meaning: 'PENDING_VERIFICATION'
    })];
  })));

  const photoVideoIndex = schema.version === 'LEGACY_51' ? 48 : 50;
  return Object.freeze({
    schemaVersion: schema.version,
    fields: Object.freeze(fields),
    parasitePrevention: parasites,
    consents,
    photoVideoConsent: Object.freeze({
      response: normalizedRow[photoVideoIndex] ?? '', accepted: null, approvalImpact: 'NONE', meaning: 'PENDING_VERIFICATION'
    }),
    signatureReference: normalizedRow[photoVideoIndex + 1] ?? '',
    signerName: normalizedRow[photoVideoIndex + 2] ?? '',
    normalizedRow: Object.freeze(normalizedRow),
    rowCoverage: Object.freeze({
      returnedCellCount, normalizedColumnCount: schema.columnCount,
      paddedTrailingCellCount: schema.columnCount - returnedCellCount,
      trailingCellEvidence: schema.columnCount === returnedCellCount
        ? 'ALL_COLUMNS_RETURNED' : 'OMITTED_BY_API_NOT_CONFIRMED_EMPTY'
    })
  });
}

function diagnoseTallySheetsRow(headers, row) {
  const schema = detectTallySheetsSchema(headers);
  if (!Array.isArray(row) || row.length > schema.columnCount) {
    throw schemaError('TALLY_SHEETS_ROW_WIDTH_MISMATCH');
  }
  const returnedCellCount = row.length;
  const normalizedRow = [...row, ...Array(schema.columnCount - row.length).fill('')];
  const present = value => value !== null && value !== undefined &&
    (typeof value !== 'string' || value.trim() !== '');
  const valueType = value => !present(value) ? 'EMPTY'
    : typeof value === 'string' ? 'STRING'
      : typeof value === 'boolean' ? 'BOOLEAN'
        : typeof value === 'number' ? 'NUMBER' : 'OTHER_TYPE';
  const cellStatus = index => index >= returnedCellCount
    ? 'NOT_RETURNED_TRAILING_CELL' : present(normalizedRow[index]) ? 'PRESENT' : 'EMPTY';
  const consentStart = schema.version === 'LEGACY_51' ? 38 : 40;
  const photoVideoIndex = schema.version === 'LEGACY_51' ? 48 : 50;
  const signatureValue = normalizedRow[photoVideoIndex + 1];
  const signatureEvidence = classifySignatureEvidence(signatureValue, photoVideoIndex + 1 >= returnedCellCount);
  return Object.freeze({
    schemaVersion: schema.version,
    columnCount: schema.columnCount,
    cellStatuses: Object.freeze(normalizedRow.map((_, index) => cellStatus(index))),
    consentGroups: Object.freeze(CONSENT_GROUP_IDS.map((id, index) => Object.freeze({
      id,
      statement: cellStatus(consentStart + index * 2),
      response: cellStatus(consentStart + index * 2 + 1),
      responseType: consentStart + index * 2 + 1 >= returnedCellCount
        ? 'NOT_RETURNED_TRAILING_CELL' : valueType(normalizedRow[consentStart + index * 2 + 1]),
      accepted: null, meaning: 'MEANING_UNVERIFIED'
    }))),
    photoVideoConsent: Object.freeze({
      presence: cellStatus(photoVideoIndex),
      responseType: photoVideoIndex >= returnedCellCount ? 'NOT_RETURNED_TRAILING_CELL' : valueType(normalizedRow[photoVideoIndex]),
      sampleDeclineTokenMatched: normalizedRow[photoVideoIndex] === '동의하지 않음',
      accepted: null, approvalImpact: 'NONE', meaning: 'MEANING_UNVERIFIED'
    }),
    signatureReference: Object.freeze({ presence: cellStatus(photoVideoIndex + 1), ...signatureEvidence }),
    signerName: cellStatus(photoVideoIndex + 2),
    conditionalDetails: Object.freeze(CONDITIONAL_COLUMN_PAIRS.map(([controllerColumn, detailColumn], index) => Object.freeze({
      ruleIndex: index + 1,
      controllerColumn, controllerStatus: cellStatus(controllerColumn - 1),
      detailColumn, detailStatus: cellStatus(detailColumn - 1),
      displayState: 'UNVERIFIED_FROM_SHEETS_VALUES'
    }))),
    parasitePrevention: schema.version === 'LEGACY_51'
      ? 'NOT_COLLECTED_IN_SCHEMA' : Object.freeze({
        status: 'COLLECTED', preventionStatus: cellStatus(36), medicationAndDate: cellStatus(37)
      }),
    rowCoverage: Object.freeze({
      returnedCellCount, normalizedColumnCount: schema.columnCount,
      paddedTrailingCellCount: schema.columnCount - returnedCellCount,
      trailingCellEvidence: schema.columnCount === returnedCellCount
        ? 'ALL_COLUMNS_RETURNED' : 'OMITTED_BY_API_NOT_CONFIRMED_EMPTY'
    })
  });
}

function classifySignatureEvidence(value, notReturned = false) {
  if (notReturned) return Object.freeze({
    format: 'NOT_RETURNED_TRAILING_CELL', signedAccessParameterPresent: null,
    expiryRelatedParameterPresent: null, urlAccessed: false, retention: 'UNVERIFIED', validity: 'NOT_VERIFIED'
  });
  if (value === null || value === undefined || value === '') return Object.freeze({
    format: 'EMPTY', signedAccessParameterPresent: null,
    expiryRelatedParameterPresent: null, urlAccessed: false, retention: 'UNVERIFIED', validity: 'NOT_VERIFIED'
  });
  if (typeof value !== 'string') return Object.freeze({
    format: 'OTHER_TYPE', signedAccessParameterPresent: null,
    expiryRelatedParameterPresent: null, urlAccessed: false, retention: 'UNVERIFIED', validity: 'NOT_VERIFIED'
  });
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) throw new Error('INVALID_REFERENCE');
    const keys = [...url.searchParams.keys()];
    return Object.freeze({
      format: 'HTTPS_URL',
      signedAccessParameterPresent: keys.some(key => /(?:token|signature|auth|key|credential|access)/i.test(key)),
      expiryRelatedParameterPresent: keys.some(key => /(?:expir|expires|expiry|valid|ttl)/i.test(key)),
      urlAccessed: false, retention: 'UNVERIFIED', validity: 'NOT_VERIFIED'
    });
  } catch (_) {
    return Object.freeze({
      format: /^https:\/\//i.test(value.trim()) ? 'HTTPS_SCHEME_MALFORMED_URL' : 'NON_URL_STRING',
      signedAccessParameterPresent: null, expiryRelatedParameterPresent: null,
      urlAccessed: false, retention: 'UNVERIFIED', validity: 'NOT_VERIFIED'
    });
  }
}

function schemaError(code) { const error = new Error(code); error.code = code; return error; }

module.exports = {
  LEGACY_51, PARASITE_53, SCHEMAS, SHEET_CONNECTIONS,
  detectTallySheetsSchema, validateTallySheetsConnection,
  normalizeTallySheetsRow, diagnoseTallySheetsRow, classifySignatureEvidence
};
