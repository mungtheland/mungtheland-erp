'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const {
  PROJECT_ID,
  validatePartnerPaymentDevServerConfig,
  createPartnerPaymentDevServer
} = require('./partner-payment-dev-server');
const { TARGET_SERVICE_ACCOUNT } = require('./firebase-admin-impersonated-credential');

const ids = ['SYNTH-CO-OWNER-A', 'SYNTH-CO-OWNER-B'];
const env = { MD_PAYMENT_PARTNER_SUBJECT_IDS: JSON.stringify(ids) };

test('dedicated dev server pins the test Firebase project and requires exactly two partner subjects', () => {
  assert.deepEqual(validatePartnerPaymentDevServerConfig({ ...env, GOOGLE_CLOUD_PROJECT: PROJECT_ID }), {
    projectId: PROJECT_ID, firebaseAdminServiceAccount: TARGET_SERVICE_ACCOUNT,
    partnerSubjectIds: ids, port: 8790
  });
  assert.throws(() => validatePartnerPaymentDevServerConfig({ ...env, GOOGLE_CLOUD_PROJECT: 'production-project' }),
    /project mismatch/);
  assert.throws(() => validatePartnerPaymentDevServerConfig({}), /configuration is invalid/);
  assert.throws(() => validatePartnerPaymentDevServerConfig({ ...env, MD_PARTNER_PAYMENT_PORT: '80' }),
    /port is invalid/);
});

function request(port, pathname, { method = 'GET', headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: pathname, method, headers }, res => {
      let body = '';
      res.setEncoding('utf8'); res.on('data', chunk => { body += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on('error', reject); req.end();
  });
}

test('dedicated server is loopback-suitable, serves only login assets, and exposes read-only auth check', async () => {
  const server = createPartnerPaymentDevServer({ port: 0, authenticatePartnerPayment: async token =>
    token === 'SYNTH-TOKEN' ? { verified: true, status: 'active', role: 'co-owner', subjectId: ids[0] } : null
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  try {
    const page = await request(port, '/partner-payment-login');
    assert.equal(page.status, 200);
    assert.match(page.headers['cache-control'], /no-store/);
    assert.match(page.headers['content-security-policy'], /frame-ancestors 'none'/);
    assert.match(page.body, /sendEmailVerification/);

    const flow = await request(port, '/partner-payment-login-flow.mjs');
    assert.equal(flow.status, 200);
    assert.match(flow.headers['content-type'], /javascript/);

    const allowed = await request(port, '/api/dev/partner-payment/auth-check', {
      headers: { Authorization: 'Bearer SYNTH-TOKEN' }
    });
    assert.equal(allowed.status, 200);
    assert.deepEqual(JSON.parse(allowed.body), { authenticated: true, paymentConfirmationAuthorized: true });
    assert.doesNotMatch(allowed.body, /SYNTH-TOKEN|SYNTH-CO-OWNER/);

    const otherOrigin = await request(port, '/api/dev/partner-payment/auth-check', {
      headers: { Origin: 'https://untrusted.invalid' }
    });
    assert.equal(otherOrigin.status, 403);
    assert.equal((await request(port, '/unexpected')).status, 404);
    assert.equal((await request(port, '/api/dev/partner-payment/auth-check', { method: 'POST' })).status, 405);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
