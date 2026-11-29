'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  EDITOR_SETTINGS_CONTRACT,
  evaluateSyntheticRule,
  evaluateSyntheticDetail,
  interpretConsentResponseToken
} = require('./tally-editor-settings.contract');

const singleConditionRules = EDITOR_SETTINGS_CONTRACT.conditionalRules
  .filter(rule => rule.showWhen.operator === 'EQUALS_DISPLAY_LABEL');
const parasiteRule = EDITOR_SETTINGS_CONTRACT.conditionalRules
  .find(rule => rule.controllerKey === 'parasitePrevention');

test('five required consents preserve editor, sample and untested-unchecked evidence separately', () => {
  const consents = EDITOR_SETTINGS_CONTRACT.consentGroups;
  assert.equal(consents.length, 5);
  assert.equal(new Set(consents.map(item => item.key)).size, 5);
  for (const consent of consents) {
    assert.equal(consent.requiredIndicatorEvidence, 'EDITOR_REQUIRED_INDICATOR_OBSERVED');
    assert.equal(consent.sampleCheckedEvidence, 'SAMPLE_CHECKED_VERIFIED');
    assert.equal(consent.sampleStoredValue, true);
    assert.equal(consent.uncheckedSubmissionBehavior, 'UNCHECKED_SUBMISSION_BLOCK_NOT_TESTED');
    assert.equal(consent.adminQuestionId, 'UNVERIFIED');
    assert.equal(consent.acceptedResponseToken, 'PENDING_VERIFICATION');
  }
});

test('consent absence and unknown meaning remain blocked from acceptance', () => {
  for (const consent of EDITOR_SETTINGS_CONTRACT.consentGroups) {
    assert.deepEqual(interpretConsentResponseToken(consent, null), {
      status: 'PENDING_VERIFICATION', accepted: null, issuanceOrIntakeGate: 'BLOCKED'
    });
    assert.deepEqual(interpretConsentResponseToken(consent, 'SYNTHETIC-UNKNOWN'), {
      status: 'PENDING_VERIFICATION', accepted: null, issuanceOrIntakeGate: 'BLOCKED'
    });
  }
});

test('ten single-value conditional rules show on the configured affirmative answer and hide on negative', () => {
  assert.equal(singleConditionRules.length, 10);
  for (const rule of singleConditionRules) {
    assert.equal(rule.showWhen.value, '있음');
    const yes = evaluateSyntheticRule(rule, { [rule.controllerKey]: '있음' });
    const no = evaluateSyntheticRule(rule, { [rule.controllerKey]: '없음' });
    assert.equal(yes.displayStatus, 'DISPLAYED', rule.detailKey);
    assert.equal(yes.requiredness, true, rule.detailKey);
    assert.equal(yes.requirednessEvidenceStatus, 'EDITOR_REQUIRED_INDICATOR_OBSERVED', rule.detailKey);
    assert.equal(yes.actualSubmissionBehavior, 'NOT_FULLY_VERIFIED', rule.detailKey);
    assert.equal(no.displayStatus, 'NOT_DISPLAYED', rule.detailKey);
    assert.equal(no.valueStatus, 'NOT_APPLICABLE_WHILE_HIDDEN', rule.detailKey);
  }
});

test('parasite detail uses the three-way OR and excludes prevention-off and unknown choices', () => {
  const positive = [
    '내·외부 기생충 모두 정기적으로 예방 중',
    '내부기생충만 예방 중',
    '외부기생충만 예방 중'
  ];
  const negative = ['현재 예방하지 않음', '잘 모르겠음'];
  assert.equal(parasiteRule.showWhen.operator, 'ONE_OF_DISPLAY_LABELS');
  assert.equal(parasiteRule.showWhen.values.length, 3);
  for (const answer of positive) {
    const result = evaluateSyntheticRule(parasiteRule, { parasitePrevention: answer });
    assert.equal(result.displayStatus, 'DISPLAYED');
    assert.equal(result.actualSubmissionBehavior, 'SAMPLE_DISPLAY_AND_SHEETS_STORAGE_VERIFIED');
  }
  for (const answer of negative) {
    assert.equal(evaluateSyntheticRule(parasiteRule, { parasitePrevention: answer }).displayStatus, 'NOT_DISPLAYED');
  }
});

test('required indicator and actual submit behavior are separate; hidden and blank are distinct', () => {
  const rule = singleConditionRules[0];
  const hidden = evaluateSyntheticDetail(rule, { [rule.controllerKey]: '없음' }, '');
  const visibleBlank = evaluateSyntheticDetail(rule, { [rule.controllerKey]: '있음' }, '');
  assert.equal(hidden.valueStatus, 'NOT_APPLICABLE_WHILE_HIDDEN');
  assert.equal(visibleBlank.valueStatus, 'VISIBLE_EMPTY_REQUIREDNESS_EXECUTION_NOT_TESTED');
  assert.equal(visibleBlank.requiredness, true);
  assert.equal(visibleBlank.actualSubmissionBehavior, 'NOT_FULLY_VERIFIED');
});

test('all rules retain source, configuration evidence and unknown administrator question IDs', () => {
  assert.equal(EDITOR_SETTINGS_CONTRACT.conditionalRules.length, 11);
  for (const rule of EDITOR_SETTINGS_CONTRACT.conditionalRules) {
    assert.equal(rule.source, 'USER_PROVIDED_EDITOR_SCREENSHOT');
    assert.equal(rule.evidenceStatus, 'EDITOR_CONFIGURATION_OBSERVED');
    assert.equal(rule.requirednessEvidenceStatus, 'EDITOR_REQUIRED_INDICATOR_OBSERVED');
    assert.equal(rule.adminQuestionId, 'UNVERIFIED');
    assert.equal(rule.questionId, 'PENDING_VERIFICATION');
  }
  assert.equal(EDITOR_SETTINGS_CONTRACT.sourceFindings, 'USER_PROVIDED_EDITOR_SCREENSHOT_6_CAPTURE_SUMMARY');
  assert.equal(EDITOR_SETTINGS_CONTRACT.operationalValidationEnabled, false);
});

test('the single parasite sample does not promote the other ten branches to verified behavior', () => {
  assert.equal(parasiteRule.actualSubmissionBehavior, 'SAMPLE_DISPLAY_AND_SHEETS_STORAGE_VERIFIED');
  assert.equal(singleConditionRules.length, 10);
  assert.ok(singleConditionRules.every(rule => rule.actualSubmissionBehavior === 'NOT_FULLY_VERIFIED'));
});
