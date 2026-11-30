'use strict';

const { randomUUID } = require('node:crypto');
const { isSafeAuthFailureCode } = require('./authenticate');

function isLoopbackRequest(req) {
  const address = req?.socket?.remoteAddress;
  return address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1';
}

function createPartnerPaymentAuthCheckHandler({
  authenticatePartnerPayment, diagnosticsEnabled = false, onDiagnostic,
  correlationIdFactory = randomUUID
} = {}) {
  return async function handlePartnerPaymentAuthCheck(req, res) {
    const path = new URL(req.url, 'http://localhost').pathname;
    if (path !== '/api/dev/partner-payment/auth-check') return false;
    const localDiagnostics = diagnosticsEnabled === true && isLoopbackRequest(req);
    const correlationId = localDiagnostics ? correlationIdFactory() : undefined;
    const send = (status, body) => {
      res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'Pragma': 'no-cache',
        'X-Content-Type-Options': 'nosniff',
        ...(localDiagnostics && correlationId ? { 'X-Correlation-ID': correlationId } : {})
      });
      res.end(JSON.stringify(body));
    };
    const deny = (status, safeCode) => {
      const code = isSafeAuthFailureCode(safeCode) ? safeCode : 'AUTHENTICATION_FAILED';
      if (localDiagnostics && typeof onDiagnostic === 'function') {
        try { onDiagnostic(Object.freeze({ correlationId, stage: code })); } catch (_) {}
      }
      send(status, localDiagnostics
        ? { error: 'Payment authorization denied', code, correlationId }
        : { error: 'Payment authorization denied' });
    };
    if (req.method !== 'GET') { send(405, { error: 'Method not allowed' }); return true; }
    if (typeof authenticatePartnerPayment !== 'function') {
      deny(503, 'PARTNER_AUTH_NOT_CONFIGURED'); return true;
    }
    const authorization = req.headers?.authorization;
    const bearer = typeof authorization === 'string' ? /^Bearer ([^\s]+)$/.exec(authorization) : null;
    if (!bearer) {
      deny(authorization ? 400 : 401, authorization ? 'AUTH_REQUEST_FORMAT_INVALID' : 'AUTH_TOKEN_REQUIRED');
      return true;
    }
    try {
      const principal = await authenticatePartnerPayment(bearer[1]);
      if (!principal || principal.verified !== true || principal.status !== 'active' ||
          principal.role !== 'co-owner') {
        deny(403, 'CO_OWNER_PERMISSION_REQUIRED'); return true;
      }
      send(200, { authenticated: true, paymentConfirmationAuthorized: true });
    } catch (error) {
      deny(403, error?.code);
    }
    return true;
  };
}

module.exports = { createPartnerPaymentAuthCheckHandler, isLoopbackRequest };
