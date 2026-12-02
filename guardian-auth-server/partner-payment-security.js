'use strict';

const PAYMENT_METHODS = new Set(['BANK_TRANSFER', 'CARD_TERMINAL']);
const CONFIRMATION_FIELDS = Object.freeze([
  'requestId', 'applicationId', 'passId', 'paymentMethod', 'providerReference', 'amount'
]);
const DISCOUNT_RULES = Object.freeze({ companionAdmission: 10, multiDog: 10, openHouse: 5 });

function blocked(reason) {
  return { status: 'BLOCKED', reason };
}

function exactKeys(value, expected) {
  return value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === expected.length && expected.every(key => Object.hasOwn(value, key));
}

function validIsoInstant(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) &&
    Number.isFinite(Date.parse(value));
}

function validPartnerAllowlist(partnerSubjectIds) {
  return Array.isArray(partnerSubjectIds) && partnerSubjectIds.length === 2 &&
    partnerSubjectIds.every(id => typeof id === 'string' && /^[A-Za-z0-9._:-]{1,160}$/.test(id)) &&
    new Set(partnerSubjectIds).size === 2;
}

/** Pricing input must be a server-read approved catalogue snapshot and server-verified evidence. */
function buildApprovedPricePlan({ catalogSnapshot, discounts, applicationAt } = {}) {
  if (!exactKeys(catalogSnapshot, ['productId', 'catalogVersion', 'baseAmount', 'approvalStatus', 'source']) ||
      typeof catalogSnapshot.productId !== 'string' || !catalogSnapshot.productId ||
      !Number.isSafeInteger(catalogSnapshot.catalogVersion) || catalogSnapshot.catalogVersion < 1 ||
      !Number.isSafeInteger(catalogSnapshot.baseAmount) || catalogSnapshot.baseAmount <= 0 ||
      catalogSnapshot.approvalStatus !== 'APPROVED' || catalogSnapshot.source !== 'SERVER_CATALOG')
    return blocked('APPROVED_CATALOG_PRICE_UNVERIFIED');
  if (!exactKeys(discounts, Object.keys(DISCOUNT_RULES))) return blocked('DISCOUNT_EVIDENCE_INCOMPLETE');
  let percent = 0;
  for (const [name, rate] of Object.entries(DISCOUNT_RULES)) {
    const evidence = discounts[name];
    if (!evidence || evidence.sourceStatus !== 'SERVER_VERIFIED' || typeof evidence.eligible !== 'boolean')
      return blocked('DISCOUNT_EVIDENCE_UNVERIFIED');
    if (!evidence.eligible) continue;
    if (name === 'openHouse') {
      const eventAt = validIsoInstant(evidence.eventAt) ? Date.parse(evidence.eventAt) : NaN;
      const submittedAt = validIsoInstant(applicationAt) ? Date.parse(applicationAt) : NaN;
      if (evidence.staffApprovalStatus !== 'APPROVED' ||
          typeof evidence.staffApprovalReference !== 'string' || !evidence.staffApprovalReference.trim() ||
          !Number.isFinite(eventAt) || !Number.isFinite(submittedAt) ||
          submittedAt < eventAt || submittedAt - eventAt > 7 * 24 * 60 * 60 * 1000)
        return blocked('OPEN_HOUSE_DISCOUNT_EVIDENCE_INVALID');
    } else if (typeof evidence.reference !== 'string' || !evidence.reference.trim()) {
      return blocked('DISCOUNT_EVIDENCE_REFERENCE_REQUIRED');
    }
    percent += rate;
  }
  percent = Math.min(percent, 25);
  const numerator = catalogSnapshot.baseAmount * (100 - percent);
  if (!Number.isSafeInteger(numerator) || numerator % 100 !== 0)
    return blocked('DISCOUNT_ROUNDING_POLICY_UNVERIFIED');
  return {
    status: 'PLAN_ONLY',
    pricing: {
      productId: catalogSnapshot.productId,
      catalogVersion: catalogSnapshot.catalogVersion,
      baseAmount: catalogSnapshot.baseAmount,
      discountPercent: percent,
      approvedAmount: numerator / 100,
      appliedDiscounts: Object.entries(DISCOUNT_RULES).filter(([name]) => discounts[name].eligible).map(([name]) => name)
    },
    writes: 0
  };
}

function fingerprint(record) {
  return [record.applicationId, record.passId, record.paymentMethod,
    record.providerReference, String(record.amount)].join('\u0000');
}

/**
 * Build a payment-confirmation plan from a principal resolved by a trusted server authenticator.
 * This module does not authenticate credentials, persist evidence, call payment providers,
 * or expose an HTTP/Apps Script endpoint. Callers must never construct authenticatedPrincipal
 * from request-body fields. Until the real authenticator and durable evidence store are approved,
 * this remains a PLAN_ONLY policy boundary.
 */
function createPartnerPaymentConfirmationPlan({
  authenticatedPrincipal,
  partnerSubjectIds,
  request,
  application,
  existingEvidence = [],
  now,
  decisionIdFactory
} = {}) {
  if (!validPartnerAllowlist(partnerSubjectIds)) return blocked('PARTNER_ALLOWLIST_UNCONFIGURED');
  if (!authenticatedPrincipal || authenticatedPrincipal.verified !== true || authenticatedPrincipal.status !== 'active')
    return blocked('TRUSTED_AUTHENTICATION_REQUIRED');
  if (authenticatedPrincipal.role !== 'co-owner' || !partnerSubjectIds.includes(authenticatedPrincipal.subjectId))
    return blocked('CO_OWNER_PERMISSION_REQUIRED');
  if (!exactKeys(request, CONFIRMATION_FIELDS)) return blocked('PAYMENT_REQUEST_SHAPE_INVALID');
  if (!exactKeys(application, ['applicationId', 'status', 'approvedAmount']) ||
      application.applicationId !== request.applicationId ||
      !['APPROVED', 'CONTRACTED'].includes(application.status))
    return blocked('ADMISSION_NOT_APPROVED');
  if (application.status !== 'CONTRACTED') return blocked('SIGNED_CONTRACT_REQUIRED');
  if (!Number.isSafeInteger(application.approvedAmount) || application.approvedAmount <= 0)
    return blocked('APPROVED_AMOUNT_UNVERIFIED');
  if (typeof request.requestId !== 'string' || !/^[A-Za-z0-9._:-]{8,120}$/.test(request.requestId) ||
      typeof request.applicationId !== 'string' || !request.applicationId ||
      typeof request.passId !== 'string' || !request.passId)
    return blocked('PAYMENT_REQUEST_ID_INVALID');
  if (!PAYMENT_METHODS.has(request.paymentMethod)) return blocked('PAYMENT_METHOD_UNSUPPORTED');
  if (typeof request.providerReference !== 'string' || !request.providerReference.trim() ||
      request.providerReference.length > 160 || request.providerReference !== request.providerReference.trim())
    return blocked('PROVIDER_REFERENCE_REQUIRED');
  if (/\d[ -]?\d[ -]?\d[ -]?\d[ -]?\d[ -]?\d[ -]?\d[ -]?\d[ -]?\d[ -]?\d[ -]?\d[ -]?\d/.test(request.providerReference))
    return blocked('REFERENCE_MAY_CONTAIN_ACCOUNT_OR_CARD_NUMBER');
  if (!Number.isSafeInteger(request.amount) || request.amount !== application.approvedAmount)
    return blocked('PAYMENT_AMOUNT_MISMATCH');
  if (!Array.isArray(existingEvidence)) return blocked('PAYMENT_HISTORY_UNAVAILABLE');

  const currentFingerprint = fingerprint(request);
  const requestMatches = existingEvidence.filter(record => record?.requestId === request.requestId);
  if (requestMatches.length > 1) return blocked('DUPLICATE_REQUEST_HISTORY');
  if (requestMatches.length === 1) {
    if (fingerprint(requestMatches[0]) !== currentFingerprint) return blocked('REQUEST_ID_CONFLICT');
    if (requestMatches[0].status !== 'COMPLETED' || !partnerSubjectIds.includes(requestMatches[0].confirmedBy) ||
        !validIsoInstant(requestMatches[0].confirmedAt) || typeof requestMatches[0].decisionId !== 'string')
      return blocked('EXISTING_PAYMENT_EVIDENCE_INVALID');
    return { status: 'REPLAY', evidence: requestMatches[0], writes: 0 };
  }
  if (existingEvidence.some(record => record?.providerReference === request.providerReference))
    return blocked('PROVIDER_REFERENCE_ALREADY_USED');
  if (existingEvidence.some(record => record?.applicationId === request.applicationId || record?.passId === request.passId))
    return blocked('PAYMENT_ALREADY_CONFIRMED_FOR_TARGET');
  if (typeof now !== 'function' || typeof decisionIdFactory !== 'function')
    return blocked('SERVER_METADATA_PROVIDER_UNAVAILABLE');

  const confirmedAt = now();
  const decisionId = decisionIdFactory();
  if (!validIsoInstant(confirmedAt) ||
      typeof decisionId !== 'string' || !/^[A-Za-z0-9._:-]{8,160}$/.test(decisionId))
    return blocked('SERVER_METADATA_INVALID');
  const evidence = Object.freeze({
    requestId: request.requestId,
    decisionId,
    applicationId: request.applicationId,
    passId: request.passId,
    paymentMethod: request.paymentMethod,
    providerReference: request.providerReference,
    amount: request.amount,
    status: 'COMPLETED',
    confirmedAt,
    confirmedBy: authenticatedPrincipal.subjectId
  });
  return { status: 'PLAN_ONLY', evidence, writes: 0 };
}

/** Issuance must consume a persisted payment record and approved admission snapshot. */
function evaluatePassIssuanceGate({ application, paymentEvidence, passId, partnerSubjectIds } = {}) {
  if (!validPartnerAllowlist(partnerSubjectIds)) return blocked('PARTNER_ALLOWLIST_UNCONFIGURED');
  if (!application || application.status !== 'CONTRACTED') return blocked('ADMISSION_NOT_CONTRACTED');
  if (!paymentEvidence || paymentEvidence.status !== 'COMPLETED') return blocked('PAYMENT_NOT_CONFIRMED');
  if (paymentEvidence.applicationId !== application.applicationId || paymentEvidence.passId !== passId)
    return blocked('PAYMENT_EVIDENCE_TARGET_MISMATCH');
  if (!partnerSubjectIds.includes(paymentEvidence.confirmedBy) ||
      !PAYMENT_METHODS.has(paymentEvidence.paymentMethod) ||
      typeof paymentEvidence.providerReference !== 'string' || !paymentEvidence.providerReference.trim() ||
      !Number.isSafeInteger(paymentEvidence.amount) || paymentEvidence.amount !== application.approvedAmount ||
      typeof paymentEvidence.decisionId !== 'string' || !validIsoInstant(paymentEvidence.confirmedAt))
    return blocked('PAYMENT_EVIDENCE_INVALID');
  return { status: 'ELIGIBLE_FOR_ISSUANCE_PREFLIGHT', writes: 0 };
}

module.exports = {
  PAYMENT_METHODS,
  CONFIRMATION_FIELDS,
  buildApprovedPricePlan,
  createPartnerPaymentConfirmationPlan,
  evaluatePassIssuanceGate
};
