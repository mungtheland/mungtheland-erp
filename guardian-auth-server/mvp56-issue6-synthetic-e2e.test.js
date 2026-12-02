'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createSyntheticAdmissionRepository, createAdmissionWorkflow } = require('./admission-intake');
const { mdBuildPassIssuancePlan_ } = require('../src/PassIssuancePlan');
const { createSyntheticPassIssuanceStore } = require('./synthetic-pass-issuance-store');
const { createStaffAttendanceService } = require('./staff-attendance');
const { createCheckInPassCoordinator } = require('./checkin-pass-coordinator');
const { buildApprovedPricePlan, createPartnerPaymentConfirmationPlan, evaluatePassIssuanceGate } =
  require('./partner-payment-security');
const { createDevPaymentConfirmationDryRun } = require('./dev-payment-confirmation-dry-run');

const catalog = { catalogVersion: 6, products: [{
  productId: 'SYNTH-PASS-8', productType: 'PASS', displayName: 'Synthetic 8 visit pass', totalUses: 8,
  active: true, deductionPolicy: 'REGULAR_PASS', source: 'synthetic-only', approvalStatus: 'APPROVED', version: 6
}] };

function admissionFixture(suffix) {
  const repository = createSyntheticAdmissionRepository();
  const workflow = createAdmissionWorkflow({
    repository,
    authenticateStaff: async token => token === 'synthetic-admin'
      ? { staffId: 'SYNTH-ADMIN', role: 'admin', status: 'active' }
      : { staffId: 'SYNTH-STAFF', role: 'staff', status: 'active' },
    authenticateSubmission: async (credential, payload) => credential === 'synthetic-source'
      ? {
          verified: true, channel: 'SYNTHETIC_FIXTURE', submissionId: payload.submissionId,
          receivedAt: '2026-12-07T00:00:00.000Z', normalizedData: { guardianName: 'Synthetic Guardian', dogName: 'Synthetic Dog' },
          requiredFieldStatus: 'SYNTHETIC_FIXTURE_COMPLETE',
          contractEvidence: { accepted: true, version: '1.1', effectiveDate: '2026-12-07',
            submittedAt: '2026-12-07T00:00:00.000Z', evidenceRef: `SYNTH-EVIDENCE-${suffix}`, source: 'SYNTHETIC_FIXTURE' },
          privacyNoticeEvidence: { version: 'SYNTH-PRIVACY-1', presentedAt: '2026-12-07T00:00:00.000Z',
            evidenceRef: `SYNTH-NOTICE-${suffix}`, acknowledgment: true },
          optionalConsents: { photoVideo: false, marketing: false }
        }
      : { verified: false },
    idFactory: () => `SYNTH-APP-${suffix}`,
    now: () => '2026-12-07T00:00:01.000Z',
    contractPolicy: { version: '1.1', effectiveDate: '2026-12-07', sourceVerification: 'SYNTHETIC_FIXTURE' }
  });
  return { workflow, repository };
}

async function completeSyntheticAdmission(workflow, suffix) {
  const submitted = await workflow.submit({ credential: 'synthetic-source', rawPayload: { submissionId: `SYNTH-SUB-${suffix}` } });
  let app = submitted.application;
  app = await workflow.transition('synthetic-staff', { applicationId: app.applicationId, expectedRevision: app.revision,
    nextStatus: 'NEEDS_REVIEW', reason: 'Synthetic intake review' });
  app = await workflow.transition('synthetic-admin', { applicationId: app.applicationId, expectedRevision: app.revision,
    nextStatus: 'APPROVED', reason: 'Synthetic admission approval' });
  app = await workflow.recordFirstVisitIdentityCheck('synthetic-staff', { applicationId: app.applicationId,
    expectedRevision: app.revision, result: 'MATCHED', reason: 'Synthetic identity fixture' });
  app = await workflow.confirmContract('synthetic-staff', { applicationId: app.applicationId,
    expectedRevision: app.revision, reason: 'Synthetic contract evidence' });
  return app;
}

function issuanceFixture(suffix, { paymentStatus = 'COMPLETED', approved = true, amount = 8000 } = {}) {
  const request = {
    requestId: `REQ-SYNTH-${suffix}`, productId: 'SYNTH-PASS-8', catalogVersion: 6,
    petId: `PET-SYNTH-${suffix}`, guardianId: `GUARDIAN-SYNTH-${suffix}`,
    paymentStatus, paymentReference: `PAY-SYNTH-${suffix}`, requestedUses: 8,
    requestedStartDate: '2026-12-07', requestedExpiryDate: '2027-10-31', amount,
    sourceChannel: 'SYNTHETIC_TEST'
  };
  const verification = {
    mode: 'SYNTHETIC_FIXTURE',
    pet: { exists: true, guardianId: request.guardianId },
    payment: { verified: paymentStatus === 'COMPLETED', status: paymentStatus,
      reference: request.paymentReference, amount: request.amount },
    issuanceHistory: { complete: true, issuanceLedgerStatus: 'KNOWN_EMPTY_OR_COMPLETE',
      requestIdStatus: 'NOT_FOUND', paymentReferenceStatus: 'NOT_FOUND' }
  };
  const plan = mdBuildPassIssuancePlan_({ request, catalog: approved ? catalog : { ...catalog,
    products: catalog.products.map(product => ({ ...product, approvalStatus: 'DRAFT' })) }, verification });
  return { request, plan, verification };
}

function attendanceFixture({ failFirstDeduction = false } = {}) {
  const bookings = new Map();
  const events = new Map();
  const bookingRepository = { findById: async id => bookings.get(id) || null };
  const attendance = createStaffAttendanceService({ bookingRepository, clock: () => new Date('2026-12-07T01:00:00.000Z') });
  const consumed = new Map();
  const attempts = new Map();
  const passLedger = { consume: async ({ passId, bookingId }) => {
    const count = (attempts.get(bookingId) || 0) + 1;
    attempts.set(bookingId, count);
    if (failFirstDeduction && count === 1) throw Object.assign(new Error('Synthetic transient failure'), { code: 'SYNTHETIC_TRANSIENT' });
    if (consumed.has(bookingId)) return { remaining: 7, alreadyConsumed: true };
    consumed.set(bookingId, passId);
    return { remaining: 7, alreadyConsumed: false };
  } };
  return {
    bookings,
    attendance,
    coordinator: createCheckInPassCoordinator({ attendance, passLedger }),
    consumed,
    attempts
  };
}

async function createIssuedPass(suffix, paymentStatus = 'COMPLETED', amount = 8000) {
  const fixture = issuanceFixture(suffix, { paymentStatus, amount });
  if (fixture.plan.validationStatus !== 'PLAN_ONLY') return { ...fixture, result: null, store: null };
  const store = createSyntheticPassIssuanceStore({ clock: () => '2026-12-07T00:00:00.000Z' });
  const result = await store.issue(fixture.plan, { guardianId: fixture.request.guardianId,
    sourceChannel: fixture.request.sourceChannel, auditReference: `SYNTH-AUDIT:${fixture.request.requestId}` });
  return { ...fixture, result, store };
}

const principal = { role: 'staff', status: 'active', staffId: 'STAFF-SYNTH-001' };

test('synthetic E2E 1: intake, contract, approved discount, independent settlement, issuance, booking and attendance', async () => {
  const { workflow } = admissionFixture('001');
  const application = await completeSyntheticAdmission(workflow, '001');
  assert.equal(application.status, 'CONTRACTED');

  const pricing = buildApprovedPricePlan({
    catalogSnapshot: { productId: catalog.products[0].productId, catalogVersion: catalog.catalogVersion,
      baseAmount: 10000, approvalStatus: 'APPROVED', source: 'SERVER_CATALOG' },
    discounts: {
      companionAdmission: { eligible: false, sourceStatus: 'SERVER_VERIFIED' },
      multiDog: { eligible: false, sourceStatus: 'SERVER_VERIFIED' },
      openHouse: { eligible: true, sourceStatus: 'SERVER_VERIFIED', staffApprovalStatus: 'APPROVED',
        staffApprovalReference: 'SYNTH-DISCOUNT-001', eventAt: '2026-12-06T00:00:00Z' }
    },
    applicationAt: '2026-12-07T00:00:00Z'
  });
  assert.equal(pricing.status, 'PLAN_ONLY');
  assert.equal(pricing.pricing.approvedAmount, 9500);

  const owners = ['SYNTH-OWNER-001', 'SYNTH-OWNER-002'];
  const partner = { verified: true, role: 'co-owner', status: 'active', subjectId: owners[0] };
  const paymentApplication = { applicationId: application.applicationId,
    status: application.status, approvedAmount: pricing.pricing.approvedAmount };
  const app = { ...paymentApplication, source: 'TRUSTED_ERP',
    paymentSubmissionId: 'SYNTH-PAY-SUB-001', intakeSubmissionId: 'SYNTH-SUB-001',
    contractId: 'SYNTH-CONTRACT-001', passId: 'SYNTH-PASS-001', requestId: 'SYNTH-PAY-REQ-001' };
  const settlement = {
    source: 'TRUSTED_SETTLEMENT_PROOF', status: 'VERIFIED', verifiedByServer: true,
    applicationId: app.applicationId, receiptId: 'SYNTH-RECEIPT-001',
    verificationReference: 'SYNTH-VERIFY-001', paymentMethod: 'BANK_TRANSFER',
    providerReference: 'PAY-SYNTH-001', amount: app.approvedAmount
  };
  const metadata = { now: () => '2026-12-07T00:00:00Z', decisionIdFactory: () => 'SYNTH-DECISION-001' };
  let independentReceipt = null;
  const review = createDevPaymentConfirmationDryRun({
    ...metadata, partnerSubjectIds: owners, authenticate: async () => partner,
    readLinkedPayments: async () => ({ environment: 'DEV', readOnly: true, writes: 0, rows: [{
      paymentSubmissionId: app.paymentSubmissionId, intakeSubmissionId: app.intakeSubmissionId,
      status: 'INTAKE_REFERENCE_FOUND', reason: 'VERIFIED_DEV_LINK', writes: 0, paymentEligible: false
    }] }),
    loadTrustedApplication: async () => app,
    loadSignedContract: async () => ({ source: 'TRUSTED_ERP', status: 'SIGNED',
      applicationId: app.applicationId, contractId: app.contractId, intakeSubmissionId: app.intakeSubmissionId }),
    loadVerifiedSettlement: async () => independentReceipt,
    loadPaymentHistory: async () => ({ source: 'TRUSTED_PAYMENT_LEDGER', completeness: 'COMPLETE',
      applicationId: app.applicationId, events: [] })
  });
  const input = { idToken: 'synthetic-owner', paymentSubmissionId: app.paymentSubmissionId };
  assert.equal((await review.inspect(input)).reason, 'INDEPENDENT_SETTLEMENT_VERIFICATION_REQUIRED');
  independentReceipt = settlement;
  const paymentReview = await review.inspect(input);
  assert.equal(paymentReview.status, 'PLAN_ONLY');
  assert.equal(paymentReview.passIssuable, false);

  const request = { requestId: app.requestId, applicationId: app.applicationId, passId: app.passId,
    paymentMethod: settlement.paymentMethod, providerReference: settlement.providerReference, amount: settlement.amount };
  const partnerPlan = createPartnerPaymentConfirmationPlan({ ...metadata, authenticatedPrincipal: partner,
    partnerSubjectIds: owners, application: paymentApplication, request });
  assert.equal(partnerPlan.status, 'PLAN_ONLY');
  assert.equal(evaluatePassIssuanceGate({ application: paymentApplication,
    paymentEvidence: partnerPlan.evidence, passId: request.passId, partnerSubjectIds: owners }).status,
    'ELIGIBLE_FOR_ISSUANCE_PREFLIGHT');

  const issued = await createIssuedPass('001', 'COMPLETED', paymentReview.approvedAmount);
  assert.equal(issued.request.paymentReference, request.providerReference);
  assert.equal(issued.plan.validationStatus, 'PLAN_ONLY');
  assert.equal(issued.result.status, 'COMMITTED');
  assert.equal(issued.store.inspect().passes.length, 1);

  const journey = attendanceFixture();
  const bookingId = 'RSV-SYNTH-001';
  journey.bookings.set(bookingId, { bookingId, status: '예약' });
  const checkedIn = await journey.coordinator.checkInAndConsume({ principal, bookingId,
    passId: issued.result.passId, customerId: issued.request.guardianId });
  assert.equal(checkedIn.attendanceState, '등원 중');
  assert.equal(checkedIn.consumptionStatus, 'consumed');
  assert.equal(journey.consumed.size, 1);
  const checkedOut = await journey.attendance.transition(principal, bookingId, 'check-out');
  assert.equal(checkedOut.state, '하원 완료');
  assert.equal(journey.consumed.size, 1, 'checkout must not deduct again');
});

test('synthetic E2E 2: unapproved admission and unpaid issuance remain blocked', async () => {
  const { workflow } = admissionFixture('002');
  const submitted = await workflow.submit({ credential: 'synthetic-source', rawPayload: { submissionId: 'SYNTH-SUB-002' } });
  await workflow.transition('synthetic-staff', { applicationId: submitted.application.applicationId,
    expectedRevision: 1, nextStatus: 'NEEDS_REVIEW', reason: 'Synthetic review before authorization check' });
  await assert.rejects(() => workflow.transition('synthetic-staff', { applicationId: submitted.application.applicationId,
    expectedRevision: 2, nextStatus: 'APPROVED', reason: 'Must be admin' }), { code: 'ADMIN_PERMISSION_REQUIRED' });
  const unpaid = issuanceFixture('002', { paymentStatus: 'PENDING' });
  assert.notEqual(unpaid.plan.validationStatus, 'PLAN_ONLY');
  assert.equal(unpaid.plan.reason, 'PAYMENT_NOT_CONFIRMED');
  const unapproved = issuanceFixture('002', { approved: false });
  assert.notEqual(unapproved.plan.validationStatus, 'PLAN_ONLY');
});

test('synthetic E2E 3: deduction failure preserves check-in and same-booking retry consumes at most once', async () => {
  const journey = attendanceFixture({ failFirstDeduction: true });
  const bookingId = 'RSV-SYNTH-003';
  journey.bookings.set(bookingId, { bookingId, status: '예약' });
  const args = { principal, bookingId, passId: 'PASS-SYNTH-003', customerId: 'GUARDIAN-SYNTH-003' };
  const first = await journey.coordinator.checkInAndConsume(args);
  assert.equal(first.consumptionStatus, 'pending-reconciliation');
  assert.equal(first.reconciliationRequired, true);
  assert.equal((await journey.attendance.get(principal, bookingId)).state, '등원 중');
  const retry = await journey.coordinator.checkInAndConsume(args);
  assert.equal(retry.consumptionStatus, 'consumed');
  const replay = await journey.coordinator.checkInAndConsume(args);
  assert.equal(replay.consumptionStatus, 'already-consumed');
  assert.equal(journey.consumed.size, 1);
});

test('synthetic E2E 4: concurrent check-in calls retain one attendance transition and one booking deduction', async () => {
  const journey = attendanceFixture();
  const bookingId = 'RSV-SYNTH-004';
  journey.bookings.set(bookingId, { bookingId, status: '예약' });
  const args = { principal, bookingId, passId: 'PASS-SYNTH-004', customerId: 'GUARDIAN-SYNTH-004' };
  const [first, second] = await Promise.all([
    journey.coordinator.checkInAndConsume(args), journey.coordinator.checkInAndConsume(args)
  ]);
  assert.ok([first, second].every(result => !result.reconciliationRequired));
  assert.equal(journey.consumed.size, 1);
  assert.equal((await journey.attendance.get(principal, bookingId)).state, '등원 중');
});
