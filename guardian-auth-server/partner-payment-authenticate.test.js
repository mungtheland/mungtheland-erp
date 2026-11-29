'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  createPartnerPaymentAuthenticator,
  createPartnerPaymentConfirmationPreflight
} = require('./partner-payment-authenticate');

const partners = ['SYNTH-FIREBASE-UID-A', 'SYNTH-FIREBASE-UID-B'];
const projectId = 'synthetic-firebase-project';
const tokenA = 'synthetic-token-a-' + 'x'.repeat(120);
const tokenB = 'synthetic-token-b-' + 'x'.repeat(120);
const outsiderToken = 'synthetic-token-outsider-' + 'x'.repeat(120);

function claims(uid, overrides = {}) {
  return {
    aud: projectId,
    iss: `https://securetoken.google.com/${projectId}`,
    sub: uid,
    uid,
    email: `${uid.toLowerCase()}@example.invalid`,
    email_verified: true,
    exp: Math.floor(Date.now() / 1000) + 3600,
    firebase: { sign_in_provider: 'google.com' },
    ...overrides
  };
}

function setup({ disabled = [], overrides = {} } = {}) {
  const tokens = new Map([
    [tokenA, claims(partners[0], overrides[partners[0]])],
    [tokenB, claims(partners[1], overrides[partners[1]])],
    [outsiderToken, claims('SYNTH-FIREBASE-UID-OTHER')]
  ]);
  const verifyCalls = [];
  const firebaseAuth = {
    async verifyIdToken(token, checkRevoked) {
      verifyCalls.push({ tokenKnown: tokens.has(token), checkRevoked });
      if (token === 'SYNTH-REVOKED-' + 'x'.repeat(110)) {
        const error = Error('synthetic revoked token'); error.code = 'auth/id-token-revoked'; throw error;
      }
      if (!tokens.has(token)) throw Error('synthetic forged token');
      return tokens.get(token);
    }
  };
  const records = new Map(partners.map(uid => [uid, {
    partnerSubjectId: uid,
    email: `${uid.toLowerCase()}@example.invalid`,
    role: 'co-owner',
    status: disabled.includes(uid) ? 'revoked' : 'active'
  }]));
  const accountStore = { async findByFirebaseUid(uid) { return records.get(uid) || null; } };
  const authenticate = createPartnerPaymentAuthenticator({ firebaseAuth, accountStore, projectId,
    partnerSubjectIds: partners });
  return { authenticate, verifyCalls, accountStore };
}

test('only the two independently authenticated, active co-owner UIDs receive trusted principals', async () => {
  const { authenticate, verifyCalls } = setup();
  assert.deepEqual(await authenticate(tokenA), {
    verified: true, status: 'active', role: 'co-owner', subjectId: partners[0]
  });
  assert.deepEqual(await authenticate(tokenB), {
    verified: true, status: 'active', role: 'co-owner', subjectId: partners[1]
  });
  assert.deepEqual(verifyCalls, [{ tokenKnown: true, checkRevoked: true }, { tokenKnown: true, checkRevoked: true }]);
});

test('missing, forged, expired, wrong-project, mismatched-subject, unverified-email, and revoked tokens fail closed', async () => {
  const { authenticate } = setup({ overrides: {
    [partners[0]]: { exp: 1 },
    [partners[1]]: { aud: 'wrong-project' }
  } });
  await assert.rejects(authenticate(undefined), /Authentication failed/);
  await assert.rejects(authenticate(outsiderToken), /Authentication failed/);
  await assert.rejects(authenticate(tokenA), /Authentication failed/);
  await assert.rejects(authenticate(tokenB), /Authentication failed/);
  await assert.rejects(authenticate('SYNTH-REVOKED-' + 'x'.repeat(110)), /Authentication failed/);

  const malformed = setup({ overrides: {
    [partners[0]]: { iss: 'wrong-issuer' },
    [partners[1]]: { sub: 'SYNTH-FIREBASE-UID-DIFFERENT', email_verified: false }
  } });
  await assert.rejects(malformed.authenticate(tokenA), /Authentication failed/);
  await assert.rejects(malformed.authenticate(tokenB), /Authentication failed/);
  const nonGoogle = setup({ overrides: { [partners[0]]: { firebase: { sign_in_provider: 'password' } } } });
  await assert.rejects(nonGoogle.authenticate(tokenA), /Authentication failed/);
});

test('revoked server account and accounts not assigned co-owner role are denied', async () => {
  const revoked = setup({ disabled: [partners[0]] });
  await assert.rejects(revoked.authenticate(tokenA), /Authentication failed/);
  const wrongRole = setup();
  wrongRole.accountStore.findByFirebaseUid = async uid => uid === partners[0]
    ? { partnerSubjectId: uid, email: `${uid.toLowerCase()}@example.invalid`, role: 'staff', status: 'active' }
    : null;
  const auth = createPartnerPaymentAuthenticator({ firebaseAuth: {
    verifyIdToken: async () => claims(partners[0])
  }, accountStore: wrongRole.accountStore, projectId, partnerSubjectIds: partners });
  await assert.rejects(auth(tokenA), /Authentication failed/);
});

test('missing, duplicate, malformed partner allowlists and missing trusted store are rejected at construction', () => {
  const base = { firebaseAuth: { verifyIdToken() {} }, accountStore: { findByFirebaseUid() {} }, projectId };
  for (const ids of [undefined, ['ONLY-ONE'], [partners[0], partners[0]], ['bad id', partners[1]]]) {
    assert.throws(() => createPartnerPaymentAuthenticator({ ...base, partnerSubjectIds: ids }), /Exactly two/);
  }
  assert.throws(() => createPartnerPaymentAuthenticator({ ...base, partnerSubjectIds: partners,
    accountStore: null }), /Trusted partner account store/);
});

test('payment preflight derives actor from verified token and reads application/history only through server ports', async () => {
  const { authenticate } = setup();
  const request = { requestId: 'SYNTH-PAY-REQUEST-8001', applicationId: 'SYNTH-APP-8001',
    passId: 'SYNTH-PASS-8001', paymentMethod: 'CARD_TERMINAL',
    providerReference: 'SYNTH-TERMINAL-REF-8001', amount: 48000 };
  const loaded = [];
  const preflight = createPartnerPaymentConfirmationPreflight({
    authenticateToken: authenticate, partnerSubjectIds: partners,
    loadApplication: async id => { loaded.push(['application', id]); return {
      applicationId: 'SYNTH-APP-8001', status: 'APPROVED', approvedAmount: 48000
    }; },
    loadEvidence: async id => { loaded.push(['evidence', id]); return []; },
    now: () => '2026-11-29T09:00:00.000Z',
    decisionIdFactory: () => 'SYNTH-DECISION-8001'
  });
  const result = await preflight({ idToken: tokenB, request,
    authenticatedPrincipal: { verified: true, status: 'active', role: 'co-owner', subjectId: partners[0] },
    partnerSubjectIds: ['CLIENT-FORGED-A', 'CLIENT-FORGED-B'],
    application: { applicationId: 'SYNTH-APP-ATTACK', status: 'APPROVED', approvedAmount: 1 },
    confirmedBy: partners[0], confirmed: true });
  assert.equal(result.status, 'PLAN_ONLY');
  assert.equal(result.evidence.confirmedBy, partners[1]);
  assert.equal(result.writes, 0);
  assert.deepEqual(loaded, [['application', request.applicationId], ['evidence', request.applicationId]]);
});

test('payment preflight denies no token, forged token, and non-partner before reading payment records', async () => {
  const { authenticate } = setup();
  let reads = 0;
  const preflight = createPartnerPaymentConfirmationPreflight({
    authenticateToken: authenticate, partnerSubjectIds: partners,
    loadApplication: async () => { reads++; return null; },
    loadEvidence: async () => { reads++; return []; }
  });
  const request = { applicationId: 'SYNTH-APP-8002' };
  assert.equal((await preflight({ request })).reason, 'TRUSTED_AUTHENTICATION_REQUIRED');
  assert.equal((await preflight({ idToken: 'forged-token-' + 'x'.repeat(100), request })).reason,
    'TRUSTED_AUTHENTICATION_REQUIRED');
  assert.equal((await preflight({ idToken: outsiderToken, request })).reason,
    'TRUSTED_AUTHENTICATION_REQUIRED');
  assert.equal(reads, 0);
});

test('payment preflight blocks unavailable server record ports and makes no writes', async () => {
  const { authenticate } = setup();
  const preflight = createPartnerPaymentConfirmationPreflight({
    authenticateToken: authenticate, partnerSubjectIds: partners,
    loadApplication: async () => { throw Error('synthetic read failure'); },
    loadEvidence: async () => []
  });
  const result = await preflight({ idToken: tokenA, request: { applicationId: 'SYNTH-APP-8003' } });
  assert.deepEqual(result, { status: 'BLOCKED', reason: 'PAYMENT_HISTORY_UNAVAILABLE', writes: 0 });
});

test('auth and preflight diagnostics never return token, email, or UID values', async () => {
  const { authenticate } = setup();
  let serialized = '';
  try { await authenticate('sensitive-token-' + 'x'.repeat(110)); } catch (error) { serialized += error.message; }
  assert.doesNotMatch(serialized, /sensitive-token|example\.invalid|SYNTH-FIREBASE-UID/);
});
