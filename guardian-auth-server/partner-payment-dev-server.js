'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const {
  createPartnerPaymentAuthenticator,
  createFirebasePartnerAccountStore,
  readPartnerSubjectIds
} = require('./partner-payment-authenticate');
const { createPartnerPaymentAuthCheckHandler } = require('./partner-payment-auth-http');
const {
  TARGET_SERVICE_ACCOUNT,
  isSafeFirebaseAdminCredentialErrorCode,
  createFirebaseAdminImpersonatedCredential
} = require('./firebase-admin-impersonated-credential');

const PROJECT_ID = 'mungtheland-guardian-test';

function validatePartnerPaymentDevServerConfig(env = process.env) {
  if ((env.GOOGLE_CLOUD_PROJECT && env.GOOGLE_CLOUD_PROJECT !== PROJECT_ID) ||
      (env.GCLOUD_PROJECT && env.GCLOUD_PROJECT !== PROJECT_ID))
    throw Error('Partner development server project mismatch');
  const partnerSubjectIds = readPartnerSubjectIds(env);
  const port = env.MD_PARTNER_PAYMENT_PORT ? Number(env.MD_PARTNER_PAYMENT_PORT) : 8790;
  if (!Number.isInteger(port) || port < 1024 || port > 65535)
    throw Error('Partner development server port is invalid');
  return Object.freeze({
    projectId: PROJECT_ID,
    firebaseAdminServiceAccount: TARGET_SERVICE_ACCOUNT,
    partnerSubjectIds,
    port
  });
}

function createPartnerPaymentDevServer({ port, authenticatePartnerPayment } = {}) {
  const handleAuthCheck = createPartnerPaymentAuthCheckHandler({
    authenticatePartnerPayment,
    diagnosticsEnabled: true,
    onDiagnostic: ({ correlationId, stage }) => {
      process.stderr.write(`[partner-login] correlation=${correlationId} stage=${stage}\n`);
    }
  });
  return http.createServer((req, res) => {
    let requestPath;
    try { requestPath = new URL(req.url, 'http://localhost').pathname; }
    catch (_) { res.writeHead(400, { 'Cache-Control': 'no-store' }); res.end(); return; }
    const pagePaths = new Set(['/partner-payment-login', '/partner-payment-login-flow.mjs']);
    if (!pagePaths.has(requestPath) && requestPath !== '/api/dev/partner-payment/auth-check') {
      res.writeHead(404, { 'Cache-Control': 'no-store' }); res.end(); return;
    }
    const allowedOrigins = [`http://localhost:${port}`, `http://127.0.0.1:${port}`];
    const origin = req.headers.origin;
    if (origin && !allowedOrigins.includes(origin)) {
      res.writeHead(403, { 'Cache-Control': 'no-store' }); res.end(); return;
    }
    res.setHeader('Access-Control-Allow-Origin', origin || allowedOrigins[0]);
    res.setHeader('Vary', 'Origin');
    if (req.method === 'OPTIONS' && requestPath === '/api/dev/partner-payment/auth-check') {
      res.writeHead(204, {
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Authorization',
        'Access-Control-Max-Age': '300'
      }); res.end(); return;
    }
    if (pagePaths.has(requestPath)) {
      if (req.method !== 'GET') { res.writeHead(405, { 'Cache-Control': 'no-store' }); res.end(); return; }
      const isHtml = requestPath === '/partner-payment-login';
      res.writeHead(200, {
        'Content-Type': isHtml ? 'text/html; charset=utf-8' : 'text/javascript; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        ...(isHtml ? { 'Content-Security-Policy': "default-src 'none'; script-src 'self' 'unsafe-inline' https://www.gstatic.com; connect-src 'self' https://*.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'" } : {})
      });
      fs.createReadStream(path.join(__dirname, isHtml ? 'partner-payment-dev-login.html' : 'partner-payment-login-flow.mjs')).pipe(res);
      return;
    }
    void handleAuthCheck(req, res).catch(() => {
      if (!res.headersSent) res.writeHead(500, { 'Cache-Control': 'no-store' });
      if (!res.writableEnded) res.end();
    });
  });
}

async function main() {
  const config = validatePartnerPaymentDevServerConfig(process.env);
  const { initializeApp, deleteApp } = require('firebase-admin/app');
  const { getAuth } = require('firebase-admin/auth');
  const firebaseCredential = await createFirebaseAdminImpersonatedCredential({
    targetServiceAccount: config.firebaseAdminServiceAccount
  });
  // Probe service-account token acquisition before listening. This uses the
  // existing user ADC only as the IAM impersonation source; it does not touch
  // the Sheets client or its ADC credential instance.
  await firebaseCredential.getAccessToken();
  const app = initializeApp({ credential: firebaseCredential, projectId: config.projectId },
    'partner-payment-dev-' + randomUUID());
  const firebaseAuth = getAuth(app);
  const accountStore = createFirebasePartnerAccountStore({ firebaseAuth, partnerSubjectIds: config.partnerSubjectIds });
  const authenticatePartnerPayment = createPartnerPaymentAuthenticator({
    firebaseAuth, accountStore, projectId: config.projectId, partnerSubjectIds: config.partnerSubjectIds
  });
  const server = createPartnerPaymentDevServer({ port: config.port, authenticatePartnerPayment });
  server.on('error', async () => {
    process.stderr.write('Partner development server failed. Check the local port and test Firebase Admin configuration.\n');
    try { await deleteApp(app); } catch (_) {}
    process.exitCode = 1;
  });
  server.listen(config.port, '127.0.0.1', () => {
    process.stdout.write(`Partner development login: http://localhost:${config.port}/partner-payment-login\n`);
    process.stdout.write('Project: mungtheland-guardian-test; bind: 127.0.0.1; payment writes: disabled\n');
  });
  const stop = async () => {
    server.close(async () => { try { await deleteApp(app); } catch (_) {} process.exit(0); });
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

if (require.main === module) {
  main().catch(error => {
    const code = isSafeFirebaseAdminCredentialErrorCode(error?.code)
      ? error.code : 'FIREBASE_ADMIN_IMPERSONATION_FAILED';
    process.stderr.write(`[partner-login] startup ${code}\n`);
    process.exitCode = 1;
  });
}

module.exports = { PROJECT_ID, validatePartnerPaymentDevServerConfig, createPartnerPaymentDevServer, main };
