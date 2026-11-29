'use strict';

const { createGuardianAuthenticator } = require('./authenticate');
const { createPartnerPaymentConfirmationPlan } = require('./partner-payment-security');

function validPartnerSubjectIds(ids) {
  return Array.isArray(ids) && ids.length === 2 &&
    ids.every(id => typeof id === 'string' && /^[A-Za-z0-9._:-]{1,160}$/.test(id)) &&
    new Set(ids).size === 2;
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
  const googleOnlyFirebaseAuth = {
    verifyIdToken: async (idToken, checkRevoked) => {
      const claims = await firebaseAuth.verifyIdToken(idToken, checkRevoked);
      if (claims?.firebase?.sign_in_provider !== 'google.com') throw Error('Authentication failed');
      return claims;
    }
  };

  const verify = createGuardianAuthenticator({
    firebaseAuth: googleOnlyFirebaseAuth,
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
  createPartnerPaymentConfirmationPreflight,
  validPartnerSubjectIds
};
