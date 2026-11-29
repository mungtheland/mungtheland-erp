'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createSyntheticAdmissionRepository, createAdmissionWorkflow } = require('./admission-intake');
const { mdBuildPassIssuancePlan_ } = require('../src/PassIssuancePlan');
const { createSyntheticPassIssuanceStore } = require('./synthetic-pass-issuance-store');
const { createStaffAttendanceService } = require('./staff-attendance');
const { createCheckInPassCoordinator } = require('./checkin-pass-coordinator');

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
          receivedAt: '2026-11-29T00:00:00.000Z', normalizedData: { guardianName: 'Synthetic Guardian', dogName: 'Synthetic Dog' },
          requiredFieldStatus: 'SYNTHETIC_FIXTURE_COMPLETE',
          contractEvidence: { accepted: true, version: '1.0', effectiveDate: '2026-12-07',
            submittedAt: '2026-11-29T00:00:00.000Z', evidenceRef: `SYNTH-EVIDENCE-${suffix}`, source: 'SYNTHETIC_FIXTURE' },
          privacyNoticeEvidence: { version: 'SYNTH-PRIVACY-1', presentedAt: '2026-11-29T00:00:00.000Z',
            evidenceRef: `SYNTH-NOTICE-${suffix}`, acknowledgment: true },
          optionalConsents: { photoVideo: false, marketing: false }
        }
      : { verified: false },
    idFactory: () => `SYNTH-APP-${suffix}`,
    now: () => '2026-11-29T00:00:01.000Z',
    contractPolicy: { version: '1.0', effectiveDate: '2026-12-07', sourceVerification: 'SYNTHETIC_FIXTURE' }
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

function issuanceFixture(suffix, { paymentStatus = 'COMPLETED', approved = true } = {}) {
  const request = {
    requestId: `REQ-SYNTH-${suffix}`, productId: 'SYNTH-PASS-8', catalogVersion: 6,
    petId: `PET-SYNTH-${suffix}`, guardianId: `GUARDIAN-SYNTH-${suffix}`,
    paymentStatus, paymentReference: `PAY-SYNTH-${suffix}`, requestedUses: 8,
    requestedStartDate: '2026-11-01', requestedExpiryDate: '2027-10-31', amount: 8000,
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
  const attendance = createStaffAttendanceService({ bookingRepository, clock: () => new Date('2026-11-29T01:00:00.000Z') });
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

async function createIssuedPass(suffix, paymentStatus = 'COMPLETED') {
  const fixture = issuanceFixture(suffix, { paymentStatus });
  if (fixture.plan.validationStatus !== 'PLAN_ONLY') return { ...fixture, result: null, store: null };
  const store = createSyntheticPassIssuanceStore({ clock: () => '2026-11-29T00:00:00.000Z' });
  const result = await store.issue(fixture.plan, { guardianId: fixture.request.guardianId,
    sourceChannel: fixture.request.sourceChannel, auditReference: `SYNTH-AUDIT:${fixture.request.requestId}` });
  return { ...fixture, result, store };
}

const principal = { role: 'staff', status: 'active', staffId: 'STAFF-SYNTH-001' };

test('synthetic E2E 1: intake approval, contract, paid pass issuance, booking, check-in deduction, and check-out', async () => {
  const { workflow } = admissionFixture('001');
  const application = await completeSyntheticAdmission(workflow, '001');
  assert.equal(application.status, 'CONTRACTED');

  const issued = await createIssuedPass('001');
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
