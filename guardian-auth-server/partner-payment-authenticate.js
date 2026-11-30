'use strict';

const { createGuardianAuthenticator } = require('./authenticate');
const { createPartnerPaymentConfirmationPlan } = require('./partner-payment-security');
const PARTNER_ALLOWLIST_ENV = 'MD_PAYMENT_PARTNER_SUBJECT_IDS';
const ALLOWED_SIGN_IN_PROVIDERS = new Set(['google.com', 'password']);

function validPartnerSubjectIds(ids) {
  return Array.isArray(ids) && ids.length === 2 &&
    ids.every(id => typeof id === 'string' && /^[A-Za-z0-9._:-]{1,160}$/.test(id)) &&
    new Set(ids).size === 2;
}

/** Read a JSON array of exactly two Firebase UIDs from server environment. */
function readPartnerSubjectIds(env = process.env) {
  let ids;
  try { ids = JSON.parse(env?.[PARTNER_ALLOWLIST_ENV] || ''); }
  catch (_) { throw Error('Partner payment authentication configuration is invalid'); }
  if (!validPartnerSubjectIds(ids))
    throw Error('Partner payment authentication configuration is invalid');
  return Object.freeze([...ids]);
}

/** Firebase Admin metadata adapter; reads only allowlisted accounts at login. */
function createFirebasePartnerAccountStore({ firebaseAuth, partnerSubjectIds } = {}) {
  if (!validPartnerSubjectIds(partnerSubjectIds)) throw Error('Exactly two partner subject IDs are required');
  if (!firebaseAuth || typeof firebaseAuth.getUser !== 'function')
    throw Error('Firebase account reader required');
  const allowed = Object.freeze([...partnerSubjectIds]);
  return Object.freeze({
    async findByFirebaseUid(uid) {
      if (!allowed.includes(uid)) return null;
      let user;
      try { user = await firebaseAuth.getUser(uid); } catch (_) { return null; }
      if (!user || typeof user.email !== 'string' || user.emailVerified !== true || user.disabled === true)
        return { partnerSubjectId: uid, email: user?.email || '', role: 'co-owner', status: 'inactive' };
      return { partnerSubjectId: uid, email: user.email, role: 'co-owner', status: 'active' };
    }
  });
}

/**
 * Creates a Firebase ID-token authenticator for the two server-allowlisted
 * co-owner Firebase UIDs. The account store is trusted server state and must
 * resolve role/status/email by verified UID; request claims are never used.
 */
function createPartnerPaymentAuthenticator({
  firebaseAuth, accountStore, projectId, partnerSubjectIds, onDiagnostic
} = {}) {
  if (!validPartnerSubjectIds(partnerSubjectIds)) throw Error('Exactly two partner subject IDs are required');
  if (!firebaseAuth || typeof firebaseAuth.verifyIdToken !== 'function')
    throw Error('Firebase verifier required');
  if (!accountStore || typeof accountStore.findByFirebaseUid !== 'function')
    throw Error('Trusted partner account store required');
  const allowed = Object.freeze([...partnerSubjectIds]);
  const approvedProviderFirebaseAuth = {
    verifyIdToken: async (idToken, checkRevoked) => {
      const claims = await firebaseAuth.verifyIdToken(idToken, checkRevoked);
      if (!ALLOWED_SIGN_IN_PROVIDERS.has(claims?.firebase?.sign_in_provider))
        throw Error('Authentication failed');
      return claims;
    }
  };

  const verify = createGuardianAuthenticator({
    firebaseAuth: approvedProviderFirebaseAuth,
    projectId,
    onDiagnostic,
    accountStore: {
      findByFirebaseUid: async uid => {
        if (!allowed.includes(uid)) return null;
        const record = await accountStore.findByFirebaseUid(uid);
        if (!record || record.status !== 'active' || record.role !== 'co-owner' ||
            record.partnerSubjectId !== uid || typeof record.email !== 'string') return null;
        return { customerId: uid, status: 'active', email: record.email };
      }
    }
  });

  return async idToken => {
    const principal = await verify(idToken);
    if (!allowed.includes(principal.firebaseUid) || principal.customerId !== principal.firebaseUid)
      throw Error('Authentication failed');
    return Object.freeze({
      verified: true,
      status: 'active',
      role: 'co-owner',
      subjectId: principal.firebaseUid
    });
  };
}

/** Server bootstrap convenience; the actual IDs stay in process environment. */
function createPartnerPaymentAuthenticatorFromEnvironment({ firebaseAuth, accountStore, projectId, env, onDiagnostic } = {}) {
  const partnerSubjectIds = readPartnerSubjectIds(env);
  return createPartnerPaymentAuthenticator({ firebaseAuth, accountStore, projectId, partnerSubjectIds, onDiagnostic });
}

/**
 * Development-only, no-write Issue #7 policy adapter. Application and payment
 * history are loaded through server-owned read ports; callers cannot assert
 * authenticatedPrincipal, partner IDs, amount, or prior evidence.
 */
function createPartnerPaymentConfirmationPreflight({
  authenticateToken, partnerSubjectIds, loadApplication, loadEvidence,
  now, decisionIdFactory
} = {}) {
  return async ({ idToken, request } = {}) => {
    if (typeof authenticateToken !== 'function' || !validPartnerSubjectIds(partnerSubjectIds) ||
        typeof loadApplication !== 'function' || typeof loadEvidence !== 'function')
      return { status: 'BLOCKED', reason: 'PARTNER_PAYMENT_AUTH_NOT_CONFIGURED', writes: 0 };
    if (typeof idToken !== 'string' || !idToken)
      return { status: 'BLOCKED', reason: 'TRUSTED_AUTHENTICATION_REQUIRED', writes: 0 };

    let principal;
    try { principal = await authenticateToken(idToken); }
    catch (_) { return { status: 'BLOCKED', reason: 'TRUSTED_AUTHENTICATION_REQUIRED', writes: 0 }; }
    if (!principal || principal.verified !== true || principal.status !== 'active' ||
        principal.role !== 'co-owner' || !partnerSubjectIds.includes(principal.subjectId))
      return { status: 'BLOCKED', reason: 'CO_OWNER_PERMISSION_REQUIRED', writes: 0 };

    let application;
    let existingEvidence;
    try {
      application = await loadApplication(request?.applicationId);
      existingEvidence = await loadEvidence(request?.applicationId);
    } catch (_) {
      return { status: 'BLOCKED', reason: 'PAYMENT_HISTORY_UNAVAILABLE', writes: 0 };
    }
    return createPartnerPaymentConfirmationPlan({
      authenticatedPrincipal: principal,
      partnerSubjectIds,
      request,
      application,
      existingEvidence,
      now,
      decisionIdFactory
    });
  };
}

module.exports = {
  createPartnerPaymentAuthenticator,
  createPartnerPaymentAuthenticatorFromEnvironment,
  createFirebasePartnerAccountStore,
  createPartnerPaymentConfirmationPreflight,
  readPartnerSubjectIds,
  validPartnerSubjectIds
};
