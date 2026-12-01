'use strict';

const PROJECT_ID = 'mungtheland-guardian-test';
const TARGET_SERVICE_ACCOUNT = 'mungtheland-payment-auth-dev@mungtheland-guardian-test.iam.gserviceaccount.com';
const SOURCE_SCOPE = 'https://www.googleapis.com/auth/cloud-platform';
const FIREBASE_AUTH_SCOPE = 'https://www.googleapis.com/auth/identitytoolkit';

const SAFE_FAILURE_CODES = new Set([
  'FIREBASE_ADMIN_IMPERSONATION_CONFIG_INVALID',
  'FIREBASE_ADMIN_SOURCE_ADC_UNAVAILABLE',
  'FIREBASE_ADMIN_IMPERSONATION_API_DISABLED',
  'FIREBASE_ADMIN_IMPERSONATION_SCOPE_INSUFFICIENT',
  'FIREBASE_ADMIN_IMPERSONATION_DENIED',
  'FIREBASE_ADMIN_IMPERSONATION_TARGET_UNAVAILABLE',
  'FIREBASE_ADMIN_IMPERSONATION_TRANSPORT_FAILED',
  'FIREBASE_ADMIN_IMPERSONATION_FAILED'
]);

function safeImpersonationFailureCode(error) {
  const details = error?.response?.data?.error?.details;
  if (Array.isArray(details)) {
    for (const detail of details.slice(0, 20)) {
      const reason = detail?.reason;
      const service = detail?.metadata?.service;
      if (reason === 'SERVICE_DISABLED' && service === 'iamcredentials.googleapis.com')
        return 'FIREBASE_ADMIN_IMPERSONATION_API_DISABLED';
      if (reason === 'ACCESS_TOKEN_SCOPE_INSUFFICIENT')
        return 'FIREBASE_ADMIN_IMPERSONATION_SCOPE_INSUFFICIENT';
      if (reason === 'IAM_PERMISSION_DENIED')
        return 'FIREBASE_ADMIN_IMPERSONATION_DENIED';
    }
  }
  const status = Number(error?.response?.status || error?.status);
  if (status === 403) return 'FIREBASE_ADMIN_IMPERSONATION_DENIED';
  if (status === 404) return 'FIREBASE_ADMIN_IMPERSONATION_TARGET_UNAVAILABLE';
  if (['ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN'].includes(error?.code))
    return 'FIREBASE_ADMIN_IMPERSONATION_TRANSPORT_FAILED';
  return 'FIREBASE_ADMIN_IMPERSONATION_FAILED';
}

function safeFailure(code) {
  const error = new Error('Firebase Admin development credential initialization failed');
  error.code = SAFE_FAILURE_CODES.has(code) ? code : 'FIREBASE_ADMIN_IMPERSONATION_FAILED';
  return error;
}

function isSafeFirebaseAdminCredentialErrorCode(code) {
  return SAFE_FAILURE_CODES.has(code);
}

async function createFirebaseAdminImpersonatedCredential({
  targetServiceAccount,
  GoogleAuthClass,
  ImpersonatedClass,
  UserRefreshClientClass,
  now = Date.now
} = {}) {
  if (targetServiceAccount !== TARGET_SERVICE_ACCOUNT)
    throw safeFailure('FIREBASE_ADMIN_IMPERSONATION_CONFIG_INVALID');
  const GoogleAuth = GoogleAuthClass || require('google-auth-library').GoogleAuth;
  const Impersonated = ImpersonatedClass || require('google-auth-library').Impersonated;
  const UserRefreshClient = UserRefreshClientClass || require('google-auth-library').UserRefreshClient;
  let sourceClient;
  try {
    sourceClient = await new GoogleAuth({ scopes: [SOURCE_SCOPE] }).getClient();
  } catch (_) {
    throw safeFailure('FIREBASE_ADMIN_SOURCE_ADC_UNAVAILABLE');
  }
  // Support both user ADC and keyless impersonated-service-account ADC.
  // IAM authorization is checked by Google when the token is requested.
  if (!(sourceClient instanceof UserRefreshClient) && !(sourceClient instanceof Impersonated))
    throw safeFailure('FIREBASE_ADMIN_SOURCE_ADC_UNAVAILABLE');
  // Scope the IAM Credentials consumer project to the pinned Firebase test
  // project on this client instance only. This does not edit ADC or the
  // independent Sheets GoogleAuth client.
  sourceClient.quotaProjectId = PROJECT_ID;
  let impersonated;
  try {
    impersonated = new Impersonated({
      sourceClient,
      targetPrincipal: targetServiceAccount,
      targetScopes: [FIREBASE_AUTH_SCOPE],
      lifetime: 900
    });
  } catch (_) {
    throw safeFailure('FIREBASE_ADMIN_IMPERSONATION_CONFIG_INVALID');
  }
  return Object.freeze({
    async getAccessToken() {
      try {
        const { token } = await impersonated.getAccessToken();
        const expiry = Number(impersonated.credentials?.expiry_date);
        const expiresIn = Math.floor((expiry - now()) / 1000);
        if (typeof token !== 'string' || !token || !Number.isFinite(expiresIn) || expiresIn <= 0)
          throw safeFailure('FIREBASE_ADMIN_IMPERSONATION_FAILED');
        return { access_token: token, expires_in: expiresIn };
      } catch (error) {
        if (SAFE_FAILURE_CODES.has(error?.code)) throw safeFailure(error.code);
        throw safeFailure(safeImpersonationFailureCode(error));
      }
    }
  });
}

module.exports = {
  PROJECT_ID,
  TARGET_SERVICE_ACCOUNT,
  SOURCE_SCOPE,
  FIREBASE_AUTH_SCOPE,
  isSafeFirebaseAdminCredentialErrorCode,
  safeImpersonationFailureCode,
  createFirebaseAdminImpersonatedCredential
};
