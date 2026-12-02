'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  createPartnerPaymentAuthenticator,
  createPartnerPaymentAuthenticatorFromEnvironment,
  createFirebasePartnerAccountStore,
  createPartnerPaymentConfirmationPreflight
} = require('./partner-payment-authenticate');

const partners = ['SYNTH-FIREBASE-UID-A', 'SYNTH-FIREBASE-UID-B'];
const projectId = 'synthetic-firebase-project';
const tokenA = 'synthetic-token-a-' + 'x'.repeat(120);
const tokenB = 'synthetic-token-b-' + 'x'.repeat(120);
const outsiderToken = 'synthetic-token-outsider-' + 'x'.repeat(120);
const nonPartnerUids = ['SYNTH-TEST-ACCOUNT-3', 'SYNTH-TEST-ACCOUNT-4', 'SYNTH-TEST-ACCOUNT-5'];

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
    [outsiderToken, claims(nonPartnerUids[0])],
    ...nonPartnerUids.slice(1).map((uid, index) => [
      `synthetic-nonpartner-token-${index}-` + 'x'.repeat(120), claims(uid)
    ])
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
  const records = new Map([...partners, ...nonPartnerUids].map(uid => [uid, {
    partnerSubjectId: uid,
    email: `${uid.toLowerCase()}@example.invalid`,
    role: partners.includes(uid) ? 'co-owner' : 'staff',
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

test('Firebase password-provider login is supported while other providers remain denied', async () => {
  const passwordLogin = setup({ overrides: {
    [partners[0]]: { firebase: { sign_in_provider: 'password' } }
  } });
  assert.equal((await passwordLogin.authenticate(tokenA)).subjectId, partners[0]);

  const unsupported = setup({ overrides: {
    [partners[0]]: { firebase: { sign_in_provider: 'phone' } }
  } });
  await assert.rejects(unsupported.authenticate(tokenA), /Authentication failed/);
});

test('environment mapping requires exactly two unique server-only subject IDs and composes the authenticator', async () => {
  const good = { MD_PAYMENT_PARTNER_SUBJECT_IDS: JSON.stringify(partners) };
  const base = setup();
  const authenticate = createPartnerPaymentAuthenticatorFromEnvironment({
    firebaseAuth: { verifyIdToken: async () => claims(partners[0], { firebase: { sign_in_provider: 'password' } }) },
    accountStore: base.accountStore,
    projectId,
    env: good
  });
  assert.equal((await authenticate(tokenA)).subjectId, partners[0]);
  for (const env of [
    {},
    { MD_PAYMENT_PARTNER_SUBJECT_IDS: 'not-json' },
    { MD_PAYMENT_PARTNER_SUBJECT_IDS: JSON.stringify([partners[0]]) },
    { MD_PAYMENT_PARTNER_SUBJECT_IDS: JSON.stringify([partners[0], partners[0]]) }
  ]) {
    assert.throws(() => createPartnerPaymentAuthenticatorFromEnvironment({
      firebaseAuth: { verifyIdToken() {} }, accountStore: base.accountStore, projectId, env
    }), /configuration is invalid/);
  }
});

test('Firebase account mapping reads only the two allowlisted subjects and requires verified active users', async () => {
  const lookups = [];
  const store = createFirebasePartnerAccountStore({ partnerSubjectIds: partners, firebaseAuth: {
    async getUser(uid) {
      lookups.push(uid);
      if (uid === partners[0]) return { email: 'synthetic-a@example.invalid', emailVerified: true, disabled: false };
      if (uid === partners[1]) return { email: 'synthetic-b@example.invalid', emailVerified: false, disabled: false };
      return { email: 'synthetic-other@example.invalid', emailVerified: true, disabled: false };
    }
  } });
  assert.equal((await store.findByFirebaseUid(partners[0])).status, 'active');
  assert.equal((await store.findByFirebaseUid(partners[1])).status, 'inactive');
  assert.equal(await store.findByFirebaseUid(nonPartnerUids[0]), null);
  assert.deepEqual(lookups, partners);
  assert.throws(() => createFirebasePartnerAccountStore({ firebaseAuth: {}, partnerSubjectIds: partners }),
    /Firebase account reader required/);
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

test('all three non-partner test accounts are denied even though they exist in the server account store', async () => {
  const { authenticate, accountStore } = setup();
  for (const [index, uid] of nonPartnerUids.entries()) {
    assert.ok(await accountStore.findByFirebaseUid(uid));
    const token = index === 0 ? outsiderToken : `synthetic-nonpartner-token-${index - 1}-` + 'x'.repeat(120);
    await assert.rejects(authenticate(token), /Authentication failed/);
  }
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
      applicationId: 'SYNTH-APP-8001', status: 'CONTRACTED', approvedAmount: 48000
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

test('authentication failures are classified with fixed codes without raw verifier details', async () => {
  const raw = 'sensitive@example.invalid SYNTH-UID raw-error-text';
  for (const [firebaseCode, expected] of [
    ['auth/id-token-expired', 'AUTH_TOKEN_EXPIRED'],
    ['auth/id-token-revoked', 'AUTH_TOKEN_REVOKED'],
    ['auth/user-not-found', 'ACCOUNT_NOT_FOUND'],
    ['auth/insufficient-permission', 'AUTH_SERVER_PERMISSION_DENIED'],
    ['auth/invalid-credential', 'AUTH_SERVER_CREDENTIALS_UNAVAILABLE'],
    ['auth/project-not-found', 'AUTH_SERVER_PROJECT_NOT_FOUND'],
    ['auth/internal-error', 'AUTH_BACKEND_ERROR'],
    ['app/network-timeout', 'AUTH_BACKEND_TIMEOUT'],
    ['app/network-error', 'AUTH_BACKEND_UNAVAILABLE'],
    ['auth/argument-error', 'TOKEN_PROJECT_MISMATCH', 'Firebase ID token has incorrect "aud" (audience) claim: '+raw],
    ['auth/argument-error', 'TOKEN_ISSUER_MISMATCH', 'Firebase ID token has incorrect "iss" (issuer) claim: '+raw],
    ['auth/argument-error', 'AUTH_TOKEN_INVALID', 'Firebase ID token header is malformed: '+raw],
    ['arbitrary-secret-code', 'AUTH_TOKEN_VERIFICATION_FAILED']
  ]) {
    const diagnostics = [];
    const error = Error(expected === 'TOKEN_PROJECT_MISMATCH'
      ? 'Firebase ID token has incorrect "aud" (audience) claim: '+raw
      : expected === 'TOKEN_ISSUER_MISMATCH'
        ? 'Firebase ID token has incorrect "iss" (issuer) claim: '+raw
        : expected === 'AUTH_TOKEN_INVALID' && firebaseCode === 'auth/argument-error'
          ? 'Firebase ID token header is malformed: '+raw : raw);
    error.code = firebaseCode;
    const authenticate = createPartnerPaymentAuthenticator({
      firebaseAuth: { verifyIdToken: async () => { throw error; } },
      accountStore: { async findByFirebaseUid() { return null; } }, projectId, partnerSubjectIds: partners,
      onDiagnostic: code => diagnostics.push(code)
    });
    await assert.rejects(authenticate(tokenA), failure => {
      assert.equal(failure.code, expected);
      assert.equal(failure.message, 'Authentication failed');
      assert.doesNotMatch(JSON.stringify(failure), /sensitive@example|SYNTH-UID|raw-error-text|secret-code/);
      return true;
    });
    assert.deepEqual(diagnostics, [expected]);
  }
});

test('partner account lookup distinguishes allowlist, missing, disabled, unverified, mapping, and server access failures', async () => {
  const diagnoses = [];
  const baseClaims = claims(partners[0], { firebase: { sign_in_provider: 'password' } });
  const make = accountStore => createPartnerPaymentAuthenticator({
    firebaseAuth: { verifyIdToken: async () => baseClaims }, accountStore, projectId,
    partnerSubjectIds: partners, onDiagnostic: code => diagnoses.push(code)
  });
  for (const [store, expected] of [
    [{ async findByFirebaseUid() { return null; } }, 'PARTNER_ACCOUNT_NOT_FOUND'],
    [{ async findByFirebaseUid() { return { partnerSubjectId: partners[0], email: baseClaims.email, role: 'co-owner', status: 'revoked' }; } }, 'PARTNER_ACCOUNT_DISABLED'],
    [{ async findByFirebaseUid() { return { partnerSubjectId: partners[0], email: baseClaims.email, role: 'staff', status: 'active' }; } }, 'PARTNER_ACCOUNT_MAPPING_INVALID'],
    [{ async findByFirebaseUid() { const error = Error('private'); error.code = 'AUTH_SERVER_PERMISSION_DENIED'; throw error; } }, 'AUTH_SERVER_PERMISSION_DENIED'],
    [{ async findByFirebaseUid() { const error = Error('private'); error.code = 'PARTNER_ACCOUNT_NOT_FOUND'; throw error; } }, 'PARTNER_ACCOUNT_NOT_FOUND']
  ]) {
    await assert.rejects(make(store)(tokenA), error => error.code === expected);
  }
  const unverified = createFirebasePartnerAccountStore({ partnerSubjectIds: partners, firebaseAuth: {
    async getUser() { return { email: 'synthetic@example.invalid', emailVerified: false, disabled: false }; }
  } });
  await assert.rejects(make(unverified)(tokenA), error => error.code === 'PARTNER_ACCOUNT_EMAIL_UNVERIFIED');
  assert.deepEqual(diagnoses, [
    'PARTNER_ACCOUNT_NOT_FOUND','PARTNER_ACCOUNT_DISABLED','PARTNER_ACCOUNT_MAPPING_INVALID',
    'AUTH_SERVER_PERMISSION_DENIED','PARTNER_ACCOUNT_NOT_FOUND','PARTNER_ACCOUNT_EMAIL_UNVERIFIED'
  ]);
});

test('Firebase Admin account lookup errors are mapped to safe non-secret diagnostics', async () => {
  for (const [adminCode, expected] of [
    ['auth/user-not-found', 'PARTNER_ACCOUNT_NOT_FOUND'],
    ['auth/insufficient-permission', 'AUTH_SERVER_PERMISSION_DENIED'],
    ['app/invalid-credential', 'AUTH_SERVER_CREDENTIALS_UNAVAILABLE'],
    ['auth/network-request-failed', 'AUTH_PROVIDER_UNAVAILABLE'],
    ['unexpected-secret-detail', 'PARTNER_ACCOUNT_LOOKUP_FAILED']
  ]) {
    const accountStore = createFirebasePartnerAccountStore({ partnerSubjectIds: partners, firebaseAuth: {
      async getUser() { const error = Error('raw sensitive data'); error.code = adminCode; throw error; }
    } });
    const authenticate = createPartnerPaymentAuthenticator({
      firebaseAuth: { verifyIdToken: async () => claims(partners[0], { firebase: { sign_in_provider: 'password' } }) },
      accountStore, projectId, partnerSubjectIds: partners
    });
    await assert.rejects(authenticate(tokenA), error => error.code === expected &&
      !/raw sensitive data|example\.invalid|SYNTH-FIREBASE-UID/.test(JSON.stringify(error)));
  }
});

test('Firebase Auth backend details identify only the disabled Identity Toolkit API and never echo service metadata', async () => {
  const rawSensitive = 'private@example.invalid SYNTH-UID oauth-access-token';
  for (const [reason, service, expected] of [
    ['SERVICE_DISABLED', 'identitytoolkit.googleapis.com', 'AUTH_IDENTITY_TOOLKIT_API_DISABLED'],
    ['SERVICE_DISABLED', 'some-other.googleapis.com', 'AUTH_SERVER_API_DISABLED_UNKNOWN'],
    ['SERVICE_DISABLED', undefined, 'AUTH_SERVER_API_DISABLED_UNKNOWN'],
    ['ACCESS_TOKEN_SCOPE_INSUFFICIENT', 'identitytoolkit.googleapis.com', 'AUTH_SERVER_SCOPE_INSUFFICIENT'],
    ['IAM_PERMISSION_DENIED', 'identitytoolkit.googleapis.com', 'AUTH_SERVER_PERMISSION_DENIED']
  ]) {
    const diagnosticCodes = [];
    const adminError = Error(rawSensitive);
    adminError.code = 'auth/internal-error';
    const metadata = service ? { service, detail: rawSensitive } : { detail: rawSensitive };
    adminError.httpResponse = { status: 403, data: { error: { details: [{ reason, metadata }] } } };
    const authenticate = createPartnerPaymentAuthenticator({
      firebaseAuth: { verifyIdToken: async () => { throw adminError; } },
      accountStore: { async findByFirebaseUid() { return null; } }, projectId,
      partnerSubjectIds: partners, onDiagnostic: code => diagnosticCodes.push(code)
    });
    await assert.rejects(authenticate(tokenA), error => error.code === expected &&
      error.message === 'Authentication failed' &&
      !/private@example|SYNTH-UID|oauth-access-token|identitytoolkit\.googleapis|some-other\.googleapis/.test(JSON.stringify(error)));
    assert.deepEqual(diagnosticCodes, [expected]);
  }
});

test('a verified account outside the server allowlist is diagnosed but remains denied', async () => {
  const diagnoses = [];
  const outsiderClaims = claims(nonPartnerUids[0], { firebase: { sign_in_provider: 'password' } });
  const authenticate = createPartnerPaymentAuthenticator({
    firebaseAuth: { verifyIdToken: async () => outsiderClaims },
    accountStore: { async findByFirebaseUid() { throw Error('must not query non-allowlisted account'); } },
    projectId, partnerSubjectIds: partners, onDiagnostic: code => diagnoses.push(code)
  });
  await assert.rejects(authenticate(outsiderToken), error => error.code === 'PARTNER_UID_NOT_ALLOWLISTED');
  assert.deepEqual(diagnoses, ['PARTNER_UID_NOT_ALLOWLISTED']);
});
