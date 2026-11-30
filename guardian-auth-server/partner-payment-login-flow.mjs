/** Small browser-flow helpers. Tokens are passed only to the supplied request port. */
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
  await reload(user);
  if (user.emailVerified !== true) return { status: 'EMAIL_UNVERIFIED', authorized: false };
  const token = await getIdToken(user, true);
  const result = await authCheck(token);
  return result?.authorized === true
    ? { status: 'AUTHORIZED', emailVerified: true }
    : { status: 'NOT_ALLOWLISTED', emailVerified: true };
}
