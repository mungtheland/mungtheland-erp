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
    ? { authorization } : {} };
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
