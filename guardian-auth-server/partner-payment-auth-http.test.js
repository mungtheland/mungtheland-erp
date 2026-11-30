'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createPartnerPaymentAuthCheckHandler } = require('./partner-payment-auth-http');

function response() {
  return { status: null, headers: null, body: null,
    writeHead(status, headers) { this.status = status; this.headers = headers; },
    end(body) { this.body = body || ''; } };
}
function req(method = 'GET', authorization) {
  return { method, url: '/api/dev/partner-payment/auth-check', headers: authorization
    ? { authorization } : {}, socket: { remoteAddress: '127.0.0.1' } };
}

test('auth-check endpoint is read-only and returns no account identifiers', async () => {
  let tokenSeen = null;
  const handle = createPartnerPaymentAuthCheckHandler({ authenticatePartnerPayment: async token => {
    tokenSeen = token;
    return { verified: true, status: 'active', role: 'co-owner', subjectId: 'SYNTH-UID-1' };
  } });
  const res = response();
  assert.equal(await handle(req('GET', 'Bearer SYNTH-TOKEN'), res), true);
  assert.equal(tokenSeen, 'SYNTH-TOKEN');
  assert.equal(res.status, 200);
  assert.equal(res.headers['Cache-Control'], 'no-store');
  assert.deepEqual(JSON.parse(res.body), { authenticated: true, paymentConfirmationAuthorized: true });
  assert.doesNotMatch(res.body, /SYNTH-UID|SYNTH-TOKEN|subjectId|email/);
});

test('unauthenticated, non-partner, and failed verification requests fail closed', async () => {
  const denied = createPartnerPaymentAuthCheckHandler({ authenticatePartnerPayment: async () => {
    throw Error('synthetic verification failure');
  } });
  const noToken = response();
  await denied(req(), noToken);
  assert.equal(noToken.status, 401);
  const failed = response();
  await denied(req('GET', 'Bearer SYNTH-FORGED'), failed);
  assert.equal(failed.status, 403);
  assert.doesNotMatch(failed.body, /synthetic verification failure|SYNTH-FORGED/);

  const nonPartner = createPartnerPaymentAuthCheckHandler({ authenticatePartnerPayment: async () => ({
    verified: true, status: 'active', role: 'staff', subjectId: 'SYNTH-STAFF'
  }) });
  const deniedRes = response();
  await nonPartner(req('GET', 'Bearer SYNTH-STAFF-TOKEN'), deniedRes);
  assert.equal(deniedRes.status, 403);
});

test('missing server auth configuration and unsupported methods do not authenticate', async () => {
  const handle = createPartnerPaymentAuthCheckHandler();
  const unconfigured = response();
  await handle(req('GET', 'Bearer SYNTH-TOKEN'), unconfigured);
  assert.equal(unconfigured.status, 503);
  const wrongMethod = response();
  await handle(req('POST', 'Bearer SYNTH-TOKEN'), wrongMethod);
  assert.equal(wrongMethod.status, 405);
});

test('loopback diagnostic exposes only an allowlisted code and opaque correlation ID', async () => {
  const sensitive = 'SYNTH-UID secret@example.invalid token-secret';
  const events = [];
  const handle = createPartnerPaymentAuthCheckHandler({
    diagnosticsEnabled: true,
    correlationIdFactory: () => 'corr-synthetic-1',
    onDiagnostic: event => events.push(event),
    authenticatePartnerPayment: async () => { const error = Error(sensitive); error.code = 'EMAIL_NOT_VERIFIED'; throw error; }
  });
  const res = response();
  await handle(req('GET', 'Bearer SYNTH-SENSITIVE-TOKEN'), res);
  assert.equal(res.status, 403);
  assert.deepEqual(JSON.parse(res.body), {
    error: 'Payment authorization denied', code: 'EMAIL_NOT_VERIFIED', correlationId: 'corr-synthetic-1'
  });
  assert.equal(res.headers['X-Correlation-ID'], 'corr-synthetic-1');
  assert.deepEqual(events, [{ correlationId: 'corr-synthetic-1', stage: 'EMAIL_NOT_VERIFIED' }]);
  assert.doesNotMatch(res.body + JSON.stringify(events), /SYNTH-UID|secret@example|token-secret|SENSITIVE-TOKEN/);
});

test('diagnostic detail is hidden outside loopback even when enabled', async () => {
  const events = [];
  const handle = createPartnerPaymentAuthCheckHandler({
    diagnosticsEnabled: true, onDiagnostic: event => events.push(event),
    authenticatePartnerPayment: async () => { const error = Error('secret'); error.code = 'PARTNER_UID_NOT_ALLOWLISTED'; throw error; }
  });
  const request = req('GET', 'Bearer SYNTH-TOKEN'); request.socket.remoteAddress = '192.0.2.3';
  const res = response();
  await handle(request, res);
  assert.deepEqual(JSON.parse(res.body), { error: 'Payment authorization denied' });
  assert.equal(res.headers['X-Correlation-ID'], undefined);
  assert.deepEqual(events, []);
});

test('malformed authorization is distinguished from a missing token without echoing input', async () => {
  const handle = createPartnerPaymentAuthCheckHandler({ diagnosticsEnabled: true,
    correlationIdFactory: () => 'corr-request-shape', authenticatePartnerPayment: async () => {
      throw Error('must not authenticate malformed header');
    } });
  const res = response();
  await handle(req('GET', 'Basic SYNTH-SECRET'), res);
  assert.equal(res.status, 400);
  assert.equal(JSON.parse(res.body).code, 'AUTH_REQUEST_FORMAT_INVALID');
  assert.doesNotMatch(res.body, /SYNTH-SECRET|Basic/);
});
