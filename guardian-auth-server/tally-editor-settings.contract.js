'use strict';

// Declarative review contract based on user-provided editor screenshot findings.
// It is intentionally not connected to intake normalization or persistence.
const EVIDENCE_STATUS = 'USER_PROVIDED_EDITOR_SCREENSHOT_REVIEW';
const EDITOR_CONFIGURATION_OBSERVED = 'EDITOR_CONFIGURATION_OBSERVED';
const REQUIRED_INDICATOR_OBSERVED = 'EDITOR_REQUIRED_INDICATOR_OBSERVED';
const ACTUAL_SUBMISSION_NOT_VERIFIED = 'NOT_FULLY_VERIFIED';
const PENDING = 'PENDING_VERIFICATION';

function question(key, label, options = []) {
  return Object.freeze({
    key, label, options: Object.freeze([...options]),
    fieldType: PENDING, required: PENDING,
    questionId: PENDING, sheetsMapping: PENDING, evidenceStatus: EVIDENCE_STATUS
  });
}

const behaviorQuestions = Object.freeze([
  question('biteHistory', '실제 물림 이력', ['없음', '있음']),
  question('aggressionAttemptHistory', '물려고 하거나 공격적으로 달려든 이력', ['없음', '있음']),
  question('dogApproachWarning', '다른 개 접근 시 으르렁거림·이빨 노출', ['없음', '가끔 있음', '자주 있음']),
  question('resourceGuarding', '음식·장난감·휴식공간 공격 행동', ['없음', '있음', '잘 모르겠음']),
  question('dogSocialBehavior', '다른 개들과 어울리는 모습', [
    '편안하게 어울림', '처음에는 경계하지만 적응함', '다른 개를 피하거나 무서워함',
    '쉽게 흥분하거나 공격적인 행동을 보임', '어울린 경험이 거의 없음'
  ]),
  question('handlingRefusal', '사람의 접촉·안아 올리기 거부', ['없음', '있음']),
  question('separationAnxiety', '보호자와 분리 시 심한 불안·짖음·탈출 시도', ['없음', '있음', '잘 모르겠음'])
]);

const healthQuestions = Object.freeze([
  question('currentDisease', '현재 질병·치료', ['없음', '있음']),
  question('medication', '현재 복용약', ['없음', '있음']),
  question('allergy', '음식·약물 알레르기', ['없음', '있음']),
  question('recentSevenDaySymptoms', '최근 7일 이내 증상', ['없음', '있음']),
  question('vaccination', '예방접종', ['완료', '미완료', '잘 모르겠음']),
  question('parasitePrevention', '기생충 예방 상태', [
    '내·외부 기생충 모두 정기적으로 예방 중', '내부기생충만 예방 중', '외부기생충만 예방 중',
    '현재 예방하지 않음', '잘 모르겠음'
  ]),
  question('daycareCautions', '유치원 생활 중 특별 주의사항', ['없음', '있음'])
]);

const conditionalRules = Object.freeze([
  ['biteDetails', 'biteHistory', '있음'],
  ['aggressionAttemptDetails', 'aggressionAttemptHistory', '있음'],
  ['resourceGuardingDetails', 'resourceGuarding', '있음'],
  ['handlingRefusalDetails', 'handlingRefusal', '있음'],
  ['separationAnxietyDetails', 'separationAnxiety', '있음'],
  ['diseaseDetails', 'currentDisease', '있음'],
  ['medicationDetails', 'medication', '있음'],
  ['allergyDetails', 'allergy', '있음'],
  ['recentSymptomDetails', 'recentSevenDaySymptoms', '있음'],
  ['daycareCautionDetails', 'daycareCautions', '있음']
].map(([detailKey, controllerKey, equalsLabel]) => Object.freeze({
  detailKey, controllerKey,
  showWhen: Object.freeze({ operator: 'EQUALS_DISPLAY_LABEL', value: equalsLabel }),
  requiredWhenVisible: true,
  requirednessEvidenceStatus: REQUIRED_INDICATOR_OBSERVED,
  actualSubmissionBehavior: ACTUAL_SUBMISSION_NOT_VERIFIED,
  evidenceStatus: EDITOR_CONFIGURATION_OBSERVED,
  source: 'USER_PROVIDED_EDITOR_SCREENSHOT',
  adminQuestionId: 'UNVERIFIED',
  questionId: PENDING, sheetsMapping: PENDING
})).concat([Object.freeze({
  detailKey: 'parasiteProductAndLastAdministration', controllerKey: 'parasitePrevention',
  showWhen: Object.freeze({ operator: 'ONE_OF_DISPLAY_LABELS', values: Object.freeze([
    '내·외부 기생충 모두 정기적으로 예방 중', '내부기생충만 예방 중', '외부기생충만 예방 중'
  ]) }),
  requiredWhenVisible: true,
  requirednessEvidenceStatus: REQUIRED_INDICATOR_OBSERVED,
  actualSubmissionBehavior: 'SAMPLE_DISPLAY_AND_SHEETS_STORAGE_VERIFIED',
  evidenceStatus: EDITOR_CONFIGURATION_OBSERVED,
  source: 'USER_PROVIDED_EDITOR_SCREENSHOT',
  adminQuestionId: 'UNVERIFIED',
  questionId: PENDING, sheetsMapping: PENDING
})]));

const consentGroups = Object.freeze([
  ['contractTerms', '이용계약서 제1~8조 동의'],
  ['incidentLiability', '물림사고 및 손해배상 책임 안내 확인'],
  ['truthfulSafetyDisclosure', '과거 이력·건강정보 사실기재 확인'],
  ['emergencyCare', '응급진료 및 비용 부담 동의'],
  ['personalDataUse', '개인정보 수집·이용 동의']
].map(([key, label]) => Object.freeze({
  key, label, fieldType: 'CHECKBOX', required: true,
  questionId: PENDING, sheetsMapping: PENDING, acceptedResponseToken: PENDING,
  evidenceStatus: EDITOR_CONFIGURATION_OBSERVED,
  source: 'USER_PROVIDED_EDITOR_SCREENSHOT',
  requiredIndicatorEvidence: 'EDITOR_REQUIRED_INDICATOR_OBSERVED',
  sampleCheckedEvidence: 'SAMPLE_CHECKED_VERIFIED',
  sampleStoredValue: true,
  uncheckedSubmissionBehavior: 'UNCHECKED_SUBMISSION_BLOCK_NOT_TESTED',
  adminQuestionId: 'UNVERIFIED'
})));

const EDITOR_SETTINGS_CONTRACT = Object.freeze({
  formKey: 'PRzER1',
  evidenceStatus: EVIDENCE_STATUS,
  directScreenshotAccess: false,
  sourceFindings: 'USER_PROVIDED_EDITOR_SCREENSHOT_6_CAPTURE_SUMMARY',
  sheetsManifestChanged: false,
  operationalValidationEnabled: false,
  contractVersion: Object.freeze({ value: '1.0', effectiveDate: '2026-12-07', evidenceStatus: EVIDENCE_STATUS }),
  behaviorQuestions,
  healthQuestions,
  conditionalRules,
  consentGroups,
  photoVideoConsent: Object.freeze({
    key: 'photoVideoPromotion', label: '사진·영상 홍보 동의',
    fieldType: PENDING, required: true,
    options: Object.freeze(['동의함', '동의하지 않음']),
    acceptedResponseToken: PENDING,
    declineBlocksApproval: false,
    questionId: PENDING, sheetsMapping: PENDING, evidenceStatus: EVIDENCE_STATUS
  }),
  marketingConsent: Object.freeze({ present: false, create: false, defaultValue: false }),
  signature: Object.freeze({
    fieldType: 'SIGNATURE', required: true, questionId: PENDING, sheetsMapping: PENDING,
    rawFormat: PENDING, storageUrlMeaning: PENDING,
    sourceAccess: PENDING, retention: PENDING,
    evidenceStatus: EVIDENCE_STATUS
  }),
  signerName: Object.freeze({
    fieldType: PENDING, required: true, questionId: PENDING, sheetsMapping: PENDING,
    evidenceStatus: EVIDENCE_STATUS
  })
});

function evaluateSyntheticRule(rule, answers) {
  if (!rule || !answers || typeof answers !== 'object') throw new TypeError('SYNTHETIC_RULE_INPUT_INVALID');
  const selected = answers[rule.controllerKey];
  const condition = rule.showWhen.operator === 'ONE_OF_DISPLAY_LABELS'
    ? rule.showWhen.values.includes(selected)
    : rule.showWhen.operator === 'EQUALS_DISPLAY_LABEL' && selected === rule.showWhen.value;
  return Object.freeze({
    detailKey: rule.detailKey,
    displayStatus: condition ? 'DISPLAYED' : 'NOT_DISPLAYED',
    valueStatus: condition ? 'VISIBLE_VALUE_NOT_EVALUATED' : 'NOT_APPLICABLE_WHILE_HIDDEN',
    requiredness: rule.requiredWhenVisible,
    requirednessEvidenceStatus: rule.requirednessEvidenceStatus,
    actualSubmissionBehavior: rule.actualSubmissionBehavior,
    adminQuestionId: rule.adminQuestionId,
    mode: 'SYNTHETIC_ONLY', operationalValidationEnabled: false
  });
}

function evaluateSyntheticDetail(rule, answers, detailValue) {
  const display = evaluateSyntheticRule(rule, answers);
  if (display.displayStatus === 'NOT_DISPLAYED') return display;
  const hasValue = typeof detailValue === 'string' ? detailValue.trim().length > 0 : detailValue != null;
  return Object.freeze({
    detailKey: rule.detailKey,
    displayStatus: 'DISPLAYED',
    valueStatus: hasValue ? 'VISIBLE_VALUE_PRESENT' : 'VISIBLE_EMPTY_REQUIREDNESS_EXECUTION_NOT_TESTED',
    requiredness: rule.requiredWhenVisible,
    requirednessEvidenceStatus: rule.requirednessEvidenceStatus,
    actualSubmissionBehavior: rule.actualSubmissionBehavior,
    adminQuestionId: rule.adminQuestionId,
    mode: 'SYNTHETIC_ONLY', operationalValidationEnabled: false
  });
}

function interpretConsentResponseToken(_group, _token) {
  return Object.freeze({ status: 'PENDING_VERIFICATION', accepted: null, issuanceOrIntakeGate: 'BLOCKED' });
}

function evaluateSyntheticPhotoVideoSelection(displayLabel) {
  if (!EDITOR_SETTINGS_CONTRACT.photoVideoConsent.options.includes(displayLabel)) {
    return Object.freeze({ status: 'UNKNOWN_SYNTHETIC_LABEL', accepted: null, approvalImpact: 'NOT_EVALUATED' });
  }
  if (displayLabel === '동의하지 않음') {
    return Object.freeze({ status: 'DECLINED', accepted: false, approvalImpact: 'NONE', mode: 'SYNTHETIC_ONLY' });
  }
  return Object.freeze({ status: 'PENDING_VERIFICATION', accepted: null, approvalImpact: 'NONE', mode: 'SYNTHETIC_ONLY' });
}

function classifyObservedCell(value) {
  const empty = value === null || value === undefined || (typeof value === 'string' && value.trim() === '');
  const valueType = empty ? 'EMPTY'
    : typeof value === 'string' ? 'STRING'
      : typeof value === 'boolean' ? 'BOOLEAN'
        : typeof value === 'number' ? (Number.isFinite(value) ? 'NUMBER' : 'INVALID_NUMBER')
          : value instanceof Date ? (Number.isNaN(value.getTime()) ? 'INVALID_DATE' : 'DATE')
            : Array.isArray(value) ? 'ARRAY'
              : typeof value === 'object' ? 'OBJECT' : 'OTHER_TYPE';
  const tokenClass = valueType === 'EMPTY' ? 'EMPTY'
    : valueType === 'STRING' ? 'NONEMPTY_STRING_TOKEN'
      : valueType === 'BOOLEAN' ? (value ? 'BOOLEAN_TRUE' : 'BOOLEAN_FALSE')
        : valueType === 'NUMBER' ? 'NUMBER_TOKEN' : 'NONSCALAR_OR_UNSUPPORTED_TOKEN';
  return Object.freeze({
    presence: valueType === 'EMPTY' ? 'EMPTY' : 'PRESENT',
    valueType, tokenClass,
    tokenEvidence: valueType === 'EMPTY' ? 'NOT_OBSERVED' : 'OBSERVED_IN_SINGLE_TEST_RESPONSE'
  });
}

function classifyConsentPairObservation(statementValue, responseValue) {
  const statement = classifyObservedCell(statementValue);
  const response = classifyObservedCell(responseValue);
  return Object.freeze({
    pairStructure: 'TWO_DISTINCT_COLUMNS',
    columns: Object.freeze([
      Object.freeze({ role: 'STATEMENT_COLUMN_CANDIDATE', ...statement }),
      Object.freeze({ role: 'RESPONSE_COLUMN_CANDIDATE', ...response })
    ]),
    roleMapping: 'HEADER_MANIFEST_CANDIDATE_ONLY',
    meaning: 'PENDING_VERIFICATION', accepted: null,
    sampleEvidence: 'OBSERVED_IN_SINGLE_TEST_RESPONSE'
  });
}

function classifySignatureReferenceObservation(value) {
  const observation = classifyObservedCell(value);
  let format = 'EMPTY';
  if (observation.presence === 'PRESENT') {
    if (typeof value !== 'string') format = 'OTHER_TYPE';
    else {
      try {
        const parsed = new URL(value);
        format = parsed.protocol === 'https:' && Boolean(parsed.hostname) && !parsed.username && !parsed.password
          ? 'HTTPS_URL' : 'NON_URL_STRING';
      } catch (_) { format = 'NON_URL_STRING'; }
    }
  }
  return Object.freeze({
    presence: observation.presence, valueType: observation.valueType, format,
    fieldType: 'PENDING_VERIFICATION', sourceMeaning: 'PENDING_VERIFICATION'
  });
}

function classifySingleResponseEvidence(responseRows) {
  if (!Number.isInteger(responseRows) || responseRows < 0) throw new TypeError('SYNTHETIC_RESPONSE_COUNT_INVALID');
  return Object.freeze({
    responseRows,
    tokenEvidence: responseRows === 1 ? 'OBSERVED_IN_SINGLE_TEST_RESPONSE' : 'SAMPLE_COUNT_NOT_SINGLE',
    allResponseVariantsVerified: false,
    automaticAcceptanceAllowed: false,
    mode: 'READ_ONLY_OBSERVATION_ONLY'
  });
}

module.exports = {
  EDITOR_SETTINGS_CONTRACT,
  evaluateSyntheticRule,
  evaluateSyntheticDetail,
  interpretConsentResponseToken,
  evaluateSyntheticPhotoVideoSelection,
  classifyObservedCell,
  classifyConsentPairObservation,
  classifySignatureReferenceObservation,
  classifySingleResponseEvidence
};
