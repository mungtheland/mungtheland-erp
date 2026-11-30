'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  PROJECT_ID,
  TARGET_SERVICE_ACCOUNT,
  SOURCE_SCOPE,
  FIREBASE_AUTH_SCOPE,
  safeImpersonationFailureCode,
  createFirebaseAdminImpersonatedCredential
} = require('./firebase-admin-impersonated-credential');

test('Firebase Admin impersonation is pinned to the development project and uses separate source and target scopes', async () => {
  class FakeUserRefreshClient { constructor() { this.identity = 'synthetic source ADC'; } }
  const sourceClient = new FakeUserRefreshClient();
  const now = 1_000_000;
  let sourceOptions;
  let impersonationOptions;
  class FakeGoogleAuth {
    constructor(options) { sourceOptions = options; }
    async getClient() { return sourceClient; }
  }
  class FakeImpersonated {
    constructor(options) {
      impersonationOptions = options;
      this.credentials = { expiry_date: now + 600_000 };
    }
    async getAccessToken() { return { token: 'SYNTHETIC_ACCESS_TOKEN' }; }
  }
  const credential = await createFirebaseAdminImpersonatedCredential({
    targetServiceAccount: TARGET_SERVICE_ACCOUNT,
    GoogleAuthClass: FakeGoogleAuth,
    ImpersonatedClass: FakeImpersonated,
    UserRefreshClientClass: FakeUserRefreshClient,
    now: () => now
  });
  assert.deepEqual(sourceOptions.scopes, [SOURCE_SCOPE]);
  assert.equal(sourceClient.quotaProjectId, PROJECT_ID);
  assert.deepEqual(impersonationOptions, {
    sourceClient,
    targetPrincipal: TARGET_SERVICE_ACCOUNT,
    targetScopes: [FIREBASE_AUTH_SCOPE],
    lifetime: 900
  });
  assert.deepEqual(await credential.getAccessToken(), {
    access_token: 'SYNTHETIC_ACCESS_TOKEN', expires_in: 600
  });
  assert.equal(PROJECT_ID, 'mungtheland-guardian-test');
});

test('invalid impersonation target fails closed without constructing credentials', async () => {
  let authCreated = false;
  class FakeGoogleAuth {
    constructor() { authCreated = true; }
  }
  await assert.rejects(createFirebaseAdminImpersonatedCredential({
    targetServiceAccount: 'other-project@example.invalid',
    GoogleAuthClass: FakeGoogleAuth,
    ImpersonatedClass: class {}
  }), error => error.code === 'FIREBASE_ADMIN_IMPERSONATION_CONFIG_INVALID' &&
    error.message === 'Firebase Admin development credential initialization failed');
  assert.equal(authCreated, false);
});

test('Firebase Admin impersonation refuses a non-user source credential instead of taking another ADC path', async () => {
  class FakeGoogleAuth { async getClient() { return { getAccessToken: async () => ({ token: 'source' }) }; } }
  await assert.rejects(createFirebaseAdminImpersonatedCredential({
    targetServiceAccount: TARGET_SERVICE_ACCOUNT,
    GoogleAuthClass: FakeGoogleAuth,
    ImpersonatedClass: class {},
    UserRefreshClientClass: class FakeUserRefreshClient {}
  }), error => error.code === 'FIREBASE_ADMIN_SOURCE_ADC_UNAVAILABLE');
});

test('source ADC and impersonation failures map to fixed diagnostic codes without raw error text', async () => {
  class SourceFailure {
    constructor() {}
    async getClient() { throw Error('secret, principal, token, or key detail'); }
  }
  await assert.rejects(createFirebaseAdminImpersonatedCredential({
    targetServiceAccount: TARGET_SERVICE_ACCOUNT,
    GoogleAuthClass: SourceFailure,
    ImpersonatedClass: class {}
  }), error => error.code === 'FIREBASE_ADMIN_SOURCE_ADC_UNAVAILABLE' &&
    !/secret|principal|token|key detail/.test(error.message));

  for (const [reason, service, expected] of [
    ['SERVICE_DISABLED', 'iamcredentials.googleapis.com', 'FIREBASE_ADMIN_IMPERSONATION_API_DISABLED'],
    ['ACCESS_TOKEN_SCOPE_INSUFFICIENT', 'iamcredentials.googleapis.com', 'FIREBASE_ADMIN_IMPERSONATION_SCOPE_INSUFFICIENT'],
    ['IAM_PERMISSION_DENIED', 'iamcredentials.googleapis.com', 'FIREBASE_ADMIN_IMPERSONATION_DENIED']
  ]) {
    const raw = Error('secret, principal, token, or key detail');
    raw.response = { status: 403, data: { error: { details: [{ reason,
      metadata: { service, consumer: 'projects/123456789', detail: raw.message }
    }] } } };
    assert.equal(safeImpersonationFailureCode(raw), expected);
  }
});
