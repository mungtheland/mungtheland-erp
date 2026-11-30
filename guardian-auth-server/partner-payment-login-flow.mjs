/** Small browser-flow helpers. Tokens are passed only to the supplied request port. */
const AUTH_DIAGNOSTIC_CODES = new Set([
  'AUTH_TOKEN_REQUIRED', 'AUTH_TOKEN_FORMAT_INVALID', 'AUTH_TOKEN_EXPIRED', 'AUTH_TOKEN_REVOKED',
  'AUTH_ACCOUNT_DISABLED', 'AUTH_PROVIDER_UNAVAILABLE', 'AUTH_TOKEN_INVALID',
  'AUTH_TOKEN_VERIFICATION_FAILED', 'TOKEN_PROJECT_MISMATCH', 'TOKEN_ISSUER_MISMATCH',
  'TOKEN_SUBJECT_INVALID', 'EMAIL_NOT_VERIFIED', 'TOKEN_EMAIL_MISSING', 'AUTH_PROVIDER_NOT_ALLOWED',
  'ACCOUNT_STORE_UNAVAILABLE', 'ACCOUNT_NOT_FOUND', 'ACCOUNT_INACTIVE', 'ACCOUNT_MAPPING_INVALID',
  'ACCOUNT_EMAIL_MISMATCH', 'PARTNER_UID_NOT_ALLOWLISTED', 'PARTNER_ACCOUNT_NOT_FOUND',
  'PARTNER_ACCOUNT_DISABLED', 'PARTNER_ACCOUNT_EMAIL_UNVERIFIED', 'PARTNER_ACCOUNT_EMAIL_MISSING',
  'PARTNER_ACCOUNT_LOOKUP_UNAVAILABLE', 'PARTNER_ACCOUNT_LOOKUP_FAILED',
  'PARTNER_ACCOUNT_MAPPING_INVALID', 'PARTNER_AUTH_NOT_CONFIGURED',
  'CO_OWNER_PERMISSION_REQUIRED', 'AUTH_REQUEST_FORMAT_INVALID', 'AUTH_SERVER_PERMISSION_DENIED',
  'AUTH_SERVER_SCOPE_INSUFFICIENT', 'AUTH_SERVER_API_DISABLED',
  'AUTH_IDENTITY_TOOLKIT_API_DISABLED', 'AUTH_SERVER_API_DISABLED_UNKNOWN',
  'AUTH_SERVER_CREDENTIALS_UNAVAILABLE', 'AUTH_SERVER_PROJECT_NOT_FOUND',
  'AUTH_BACKEND_TIMEOUT', 'AUTH_BACKEND_UNAVAILABLE', 'AUTH_BACKEND_ERROR', 'AUTHENTICATION_FAILED'
]);

function safeDiagnosticCode(code) {
  return typeof code === 'string' && AUTH_DIAGNOSTIC_CODES.has(code) ? code : 'AUTHENTICATION_FAILED';
}

export async function sendVerificationEmail(user, sendEmailVerification) {
  if (!user || typeof sendEmailVerification !== 'function')
    return { status: 'BLOCKED', reason: 'AUTHENTICATED_USER_REQUIRED' };
  if (user.emailVerified === true) return { status: 'ALREADY_VERIFIED' };
  await sendEmailVerification(user);
  return { status: 'EMAIL_SENT' };
}

export async function refreshVerifiedPartner(user, { reload, getIdToken, authCheck } = {}) {
  if (!user || typeof reload !== 'function' || typeof getIdToken !== 'function' ||
      typeof authCheck !== 'function') return { status: 'BLOCKED', reason: 'AUTH_FLOW_UNAVAILABLE' };
  try { await reload(user); }
  catch (_) { return { status: 'AUTH_REFRESH_FAILED', code: 'AUTH_REFRESH_FAILED' }; }
  if (user.emailVerified !== true) return { status: 'EMAIL_UNVERIFIED', authorized: false };
  let result;
  try {
    const token = await getIdToken(user, true);
    result = await authCheck(token);
  } catch (_) {
    return { status: 'AUTH_CHECK_FAILED', emailVerified: true, code: 'AUTH_CHECK_UNAVAILABLE' };
  }
  return result?.authorized === true
    ? { status: 'AUTHORIZED', emailVerified: true }
    : { status: 'AUTH_CHECK_DENIED', emailVerified: true,
      code: safeDiagnosticCode(result?.code || (result?.httpStatus === 401 ? 'AUTH_TOKEN_REQUIRED' : undefined)) };
}

export { safeDiagnosticCode };
