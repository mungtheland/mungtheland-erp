'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  buildApprovedPricePlan,
  createPartnerPaymentConfirmationPlan,
  evaluatePassIssuanceGate
} = require('./partner-payment-security');

const partners = ['PARTNER-SYNTH-A', 'PARTNER-SYNTH-B'];
const principal = { verified: true, status: 'active', role: 'co-owner', subjectId: partners[0] };
const application = { applicationId: 'SYNTH-APP-7001', status: 'CONTRACTED', approvedAmount: 48000 };
const request = {
  requestId: 'SYNTH-PAY-REQUEST-7001', applicationId: application.applicationId,
  passId: 'SYNTH-PASS-7001', paymentMethod: 'BANK_TRANSFER',
  providerReference: 'SYNTH-BANK-REFERENCE-7001', amount: 48000
};
const plan = (overrides = {}) => createPartnerPaymentConfirmationPlan({
  authenticatedPrincipal: principal, partnerSubjectIds: partners,
  request: { ...request, ...overrides }, application, existingEvidence: [],
  now: () => '2026-11-29T09:00:00.000Z', decisionIdFactory: () => 'SYNTH-DECISION-7001'
});
const priceSnapshot = { productId: 'SYNTH-PRODUCT-8', catalogVersion: 1, baseAmount: 100000,
  approvalStatus: 'APPROVED', source: 'SERVER_CATALOG' };
const noDiscounts = () => Object.fromEntries(['companionAdmission', 'multiDog', 'openHouse'].map(name =>
  [name, { eligible: false, sourceStatus: 'SERVER_VERIFIED' }]));

test('only server-verified active co-owner identities from the exact two-person allowlist can plan confirmation', () => {
  assert.equal(plan().status, 'PLAN_ONLY');
  for (const denied of [
    null,
    { ...principal, verified: false },
    { ...principal, status: 'inactive' },
    { ...principal, role: 'staff' },
    { ...principal, subjectId: 'PARTNER-SYNTH-OTHER' }
  ]) {
    assert.equal(createPartnerPaymentConfirmationPlan({
      authenticatedPrincipal: denied, partnerSubjectIds: partners, request, application,
      now: () => '2026-11-29T09:00:00.000Z', decisionIdFactory: () => 'SYNTH-DECISION-7001'
    }).status, 'BLOCKED');
  }
  assert.equal(createPartnerPaymentConfirmationPlan({
    authenticatedPrincipal: principal, partnerSubjectIds: ['PARTNER-SYNTH-A'], request, application
  }).reason, 'PARTNER_ALLOWLIST_UNCONFIGURED');
});

test('client boolean and client-supplied actor fields cannot substitute for evidence or authentication', () => {
  assert.equal(plan({ confirmed: true }).reason, 'PAYMENT_REQUEST_SHAPE_INVALID');
  assert.equal(plan({ confirmedBy: partners[0] }).reason, 'PAYMENT_REQUEST_SHAPE_INVALID');
  assert.equal(createPartnerPaymentConfirmationPlan({
    authenticatedPrincipal: null, partnerSubjectIds: partners,
    request: { ...request, confirmed: true, role: 'co-owner', subjectId: partners[0] }, application
  }).reason, 'TRUSTED_AUTHENTICATION_REQUIRED');
});

test('admission, payment method, provider reference, and server-approved amount are required', () => {
  assert.equal(createPartnerPaymentConfirmationPlan({
    authenticatedPrincipal: principal, partnerSubjectIds: partners, request,
    application: { ...application, status: 'RECEIVED' }
  }).reason, 'ADMISSION_NOT_APPROVED');
  assert.equal(plan({ paymentMethod: 'CARD_API' }).reason, 'PAYMENT_METHOD_UNSUPPORTED');
  assert.equal(plan({ providerReference: '' }).reason, 'PROVIDER_REFERENCE_REQUIRED');
  assert.equal(plan({ providerReference: '1234 5678 9012 3456' }).reason,
    'REFERENCE_MAY_CONTAIN_ACCOUNT_OR_CARD_NUMBER');
  assert.equal(plan({ amount: 47000 }).reason, 'PAYMENT_AMOUNT_MISMATCH');
  assert.equal(createPartnerPaymentConfirmationPlan({
    authenticatedPrincipal: principal, partnerSubjectIds: partners, request,
    application: { ...application, approvedAmount: null }
  }).reason, 'APPROVED_AMOUNT_UNVERIFIED');
});

test('server-side price plan applies only evidenced discounts, the 25 percent cap, and the seven-day open-house gate', () => {
  const discounts = noDiscounts();
  discounts.companionAdmission = { eligible: true, sourceStatus: 'SERVER_VERIFIED', reference: 'SYNTH-COMPANION-1' };
  discounts.multiDog = { eligible: true, sourceStatus: 'SERVER_VERIFIED', reference: 'SYNTH-MULTIDOG-1' };
  discounts.openHouse = { eligible: true, sourceStatus: 'SERVER_VERIFIED', eventAt: '2026-11-20T00:00:00.000Z',
    staffApprovalStatus: 'APPROVED', staffApprovalReference: 'SYNTH-STAFF-APPROVAL-1' };
  const result = buildApprovedPricePlan({ catalogSnapshot: priceSnapshot, discounts,
    applicationAt: '2026-11-27T00:00:00.000Z' });
  assert.equal(result.status, 'PLAN_ONLY');
  assert.equal(result.pricing.discountPercent, 25);
  assert.equal(result.pricing.approvedAmount, 75000);
  assert.equal(result.writes, 0);
  assert.equal(buildApprovedPricePlan({ catalogSnapshot: { ...priceSnapshot, source: 'CLIENT' }, discounts,
    applicationAt: '2026-11-27T00:00:00.000Z' }).reason, 'APPROVED_CATALOG_PRICE_UNVERIFIED');
  const staleOpenHouse = { ...discounts, openHouse: { ...discounts.openHouse, eventAt: '2026-11-19T23:59:59.000Z' } };
  assert.equal(buildApprovedPricePlan({ catalogSnapshot: priceSnapshot, discounts: staleOpenHouse,
    applicationAt: '2026-11-27T00:00:00.000Z' }).reason, 'OPEN_HOUSE_DISCOUNT_EVIDENCE_INVALID');
  const unapprovedOpenHouse = { ...discounts, openHouse: { ...discounts.openHouse, staffApprovalStatus: 'PENDING' } };
  assert.equal(buildApprovedPricePlan({ catalogSnapshot: priceSnapshot, discounts: unapprovedOpenHouse,
    applicationAt: '2026-11-27T00:00:00.000Z' }).reason, 'OPEN_HOUSE_DISCOUNT_EVIDENCE_INVALID');
  const unknown = noDiscounts(); unknown.multiDog.sourceStatus = 'CLIENT_ASSERTED';
  assert.equal(buildApprovedPricePlan({ catalogSnapshot: priceSnapshot, discounts: unknown,
    applicationAt: '2026-11-27T00:00:00.000Z' }).reason, 'DISCOUNT_EVIDENCE_UNVERIFIED');
});

test('price plan blocks fractional won amounts until a rounding rule is approved', () => {
  assert.equal(buildApprovedPricePlan({ catalogSnapshot: { ...priceSnapshot, baseAmount: 101 },
    discounts: { ...noDiscounts(), openHouse: { eligible: true, sourceStatus: 'SERVER_VERIFIED',
      eventAt: '2026-11-20T00:00:00.000Z', staffApprovalStatus: 'APPROVED',
      staffApprovalReference: 'SYNTH-STAFF-APPROVAL-1' } },
    applicationAt: '2026-11-21T00:00:00.000Z' }).reason, 'DISCOUNT_ROUNDING_POLICY_UNVERIFIED');
});

test('evidence plan binds payment method, minimal reference, amount, application, pass, server time, and verified actor', () => {
  const result = plan({ paymentMethod: 'CARD_TERMINAL', providerReference: 'SYNTH-CARD-APPROVAL-7001' });
  assert.equal(result.status, 'PLAN_ONLY');
  assert.equal(result.writes, 0);
  assert.deepEqual(result.evidence, {
    requestId: request.requestId, decisionId: 'SYNTH-DECISION-7001',
    applicationId: request.applicationId, passId: request.passId,
    paymentMethod: 'CARD_TERMINAL', providerReference: 'SYNTH-CARD-APPROVAL-7001',
    amount: request.amount, status: 'COMPLETED', confirmedAt: '2026-11-29T09:00:00.000Z',
    confirmedBy: partners[0]
  });
  assert.equal(Object.hasOwn(result.evidence, 'accountNumber'), false);
  assert.equal(Object.hasOwn(result.evidence, 'cardNumber'), false);
});

test('same request replay is idempotent; changed request or reused provider reference blocks', () => {
  const first = plan();
  const saved = first.evidence;
  const replay = createPartnerPaymentConfirmationPlan({
    authenticatedPrincipal: principal, partnerSubjectIds: partners, request, application,
    existingEvidence: [saved]
  });
  assert.equal(replay.status, 'REPLAY');
  assert.equal(replay.writes, 0);
  assert.equal(createPartnerPaymentConfirmationPlan({
    authenticatedPrincipal: principal, partnerSubjectIds: partners,
    request: { ...request, providerReference: 'SYNTH-BANK-REFERENCE-CHANGED' }, application, existingEvidence: [saved]
  }).reason, 'REQUEST_ID_CONFLICT');
  assert.equal(createPartnerPaymentConfirmationPlan({
    authenticatedPrincipal: { ...principal, subjectId: partners[1] }, partnerSubjectIds: partners,
    request: { ...request, requestId: 'SYNTH-PAY-REQUEST-7002' }, application,
    existingEvidence: [saved]
  }).reason, 'PROVIDER_REFERENCE_ALREADY_USED');
});

test('issuance is blocked before contract, without payment proof, on mismatched evidence, or without approved partner', () => {
  const evidence = plan().evidence;
  assert.equal(evaluatePassIssuanceGate({ application: { ...application, status: 'APPROVED' }, paymentEvidence: evidence,
    passId: request.passId, partnerSubjectIds: partners }).reason, 'ADMISSION_NOT_CONTRACTED');
  const contracted = { ...application, status: 'CONTRACTED' };
  assert.equal(evaluatePassIssuanceGate({ application: contracted, passId: request.passId,
    partnerSubjectIds: partners }).reason, 'PAYMENT_NOT_CONFIRMED');
  assert.equal(evaluatePassIssuanceGate({ application: contracted, paymentEvidence: evidence,
    passId: 'SYNTH-PASS-OTHER', partnerSubjectIds: partners }).reason, 'PAYMENT_EVIDENCE_TARGET_MISMATCH');
  assert.equal(evaluatePassIssuanceGate({ application: contracted,
    paymentEvidence: { ...evidence, confirmedBy: 'STAFF-SYNTH-1' }, passId: request.passId,
    partnerSubjectIds: partners }).reason, 'PAYMENT_EVIDENCE_INVALID');
  assert.equal(evaluatePassIssuanceGate({ application: contracted, paymentEvidence: evidence,
    passId: request.passId, partnerSubjectIds: ['PARTNER-SYNTH-A'] }).reason,
  'PARTNER_ALLOWLIST_UNCONFIGURED');
  assert.equal(evaluatePassIssuanceGate({ application: contracted, paymentEvidence: evidence,
    passId: request.passId, partnerSubjectIds: partners }).status, 'ELIGIBLE_FOR_ISSUANCE_PREFLIGHT');
});

test('the evidence module has no persistence or external-service adapter', () => {
  const fs = require('node:fs');
  const source = fs.readFileSync(require.resolve('./partner-payment-security'), 'utf8');
  assert.doesNotMatch(source, /SpreadsheetApp|Firestore|UrlFetchApp|fetch\s*\(|appendRow|setValues|https?:\/\//);
});

test('admission approval alone cannot produce a payment confirmation plan',()=>{
 const result=createPartnerPaymentConfirmationPlan({
  authenticatedPrincipal:principal,partnerSubjectIds:partners,request,
  application:{...application,status:'APPROVED'},existingEvidence:[]
 });
 assert.equal(result.reason,'SIGNED_CONTRACT_REQUIRED');
 assert.equal(result.evidence,undefined);
});
