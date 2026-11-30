'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { join } = require('node:path');

test('verification email is sent only for an authenticated, unverified user after an explicit call', async () => {
  const { sendVerificationEmail } = await import('./partner-payment-login-flow.mjs');
  let sends = 0;
  const user = { emailVerified: false };
  assert.deepEqual(await sendVerificationEmail(user, async candidate => {
    assert.equal(candidate, user); sends++;
  }), { status: 'EMAIL_SENT' });
  assert.equal(sends, 1);
  assert.deepEqual(await sendVerificationEmail({ emailVerified: true }, async () => { sends++; }),
    { status: 'ALREADY_VERIFIED' });
  assert.equal(sends, 1);
  assert.deepEqual(await sendVerificationEmail(null, async () => { sends++; }),
    { status: 'BLOCKED', reason: 'AUTHENTICATED_USER_REQUIRED' });
});

test('verification refresh reloads user before reading emailVerified and forces a fresh ID token only when verified', async () => {
  const { refreshVerifiedPartner } = await import('./partner-payment-login-flow.mjs');
  const calls = [];
  const user = { emailVerified: false };
  const deps = {
    reload: async current => { calls.push('reload'); current.emailVerified = true; },
    getIdToken: async (_current, force) => { calls.push(`token:${force}`); return 'SYNTH-TOKEN'; },
    authCheck: async token => { calls.push(`check:${token}`); return { authorized: true }; }
  };
  assert.deepEqual(await refreshVerifiedPartner(user, deps), { status: 'AUTHORIZED', emailVerified: true });
  assert.deepEqual(calls, ['reload', 'token:true', 'check:SYNTH-TOKEN']);

  calls.length = 0;
  user.emailVerified = false;
  deps.reload = async () => { calls.push('reload'); };
  assert.deepEqual(await refreshVerifiedPartner(user, deps), { status: 'EMAIL_UNVERIFIED', authorized: false });
  assert.deepEqual(calls, ['reload']);
});

test('authorization diagnostic code survives the browser helper without exposing auth material', async () => {
  const { refreshVerifiedPartner } = await import('./partner-payment-login-flow.mjs');
  const result = await refreshVerifiedPartner({ emailVerified: true }, {
    reload: async () => {}, getIdToken: async () => 'SYNTH-PRIVATE-TOKEN',
    authCheck: async token => {
      assert.equal(token, 'SYNTH-PRIVATE-TOKEN');
      return { authorized: false, code: 'PARTNER_UID_NOT_ALLOWLISTED', httpStatus: 403 };
    }
  });
  assert.deepEqual(result, { status: 'AUTH_CHECK_DENIED', emailVerified: true,
    code: 'PARTNER_UID_NOT_ALLOWLISTED' });
  assert.doesNotMatch(JSON.stringify(result), /SYNTH-PRIVATE-TOKEN|UID-A|@example\.invalid/);
});

test('unrecognized server diagnostics collapse to a fixed safe code', async () => {
  const { refreshVerifiedPartner } = await import('./partner-payment-login-flow.mjs');
  const result = await refreshVerifiedPartner({ emailVerified: true }, {
    reload: async () => {}, getIdToken: async () => 'SYNTH-TOKEN',
    authCheck: async () => ({ authorized: false, code: 'secret@example.invalid' })
  });
  assert.equal(result.code, 'AUTHENTICATION_FAILED');
});

test('screen wires explicit email verification, state reload, forced token refresh, and no credential logging', async () => {
  const html = await readFile(join(__dirname, 'partner-payment-dev-login.html'), 'utf8');
  assert.match(html, /sendEmailVerification/);
  assert.match(html, /signInWithEmailAndPassword/);
  assert.ok(html.indexOf("$('send-verification').addEventListener") < html.indexOf('sendVerificationEmail(user,sendEmailVerification)'));
  assert.match(html, /refreshVerifiedPartner/);
  assert.match(html, /getIdToken:\(current,force\)=>current\.getIdToken\(force\)/);
  assert.ok(html.includes('/api/dev/partner-payment/auth-check'));
  assert.doesNotMatch(html, /console\.(?:log|info|error)\s*\(/);
  assert.doesNotMatch(html, /localStorage|sessionStorage/);
});
