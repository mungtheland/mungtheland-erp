'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { eligible, buildDevEnv } = require('./mungtheland-start-laptop-dev');
const user = (uid, email) => ({ uid, email, emailVerified: true, disabled: false });
const guardian = user('guardian-1', 'test.guardian@example.com');
const owners = [user('owner-1', 'owner1@example.com'), user('owner-2', 'owner2@example.com')];

test('reject unverified and disabled user', () => {
 assert.equal(eligible({...guardian,emailVerified:false}),false);
 assert.equal(eligible({...guardian,disabled:true}),false);
 assert.equal(eligible(guardian),true);
});
test('builds a DEV-only loopback configuration, with writes disabled', () => {
 const env = buildDevEnv({ MD_TEST_ATTENDANCE_PERSIST:'enabled', MD_TEST_ARRIVAL_WRITE:'enabled' },guardian,owners,'/tmp/mungtheland-dev-links');
 assert.equal(env.MD_TEST_ATTENDANCE_PERSIST,'disabled');
 assert.equal(env.MD_TEST_ARRIVAL_WRITE,'disabled');
 assert.equal(env.MD_DEV_INTAKE_LINK_ENABLED,'enabled');
 assert.equal(env.GOOGLE_CLOUD_PROJECT,'mungtheland-guardian-test');
 assert.equal(env.PORT,'8787');
 assert.deepEqual(JSON.parse(env.MD_PAYMENT_PARTNER_SUBJECT_IDS),['owner-1','owner-2']);
});
test('rejects overlapping owner and guardian accounts', () => {
 assert.throws(() => buildDevEnv({},guardian,[owners[0],guardian],'/tmp/mungtheland-dev-links'),/DEV_ACCOUNT_SELECTION_INVALID/);
});
test('rejects malformed account or relative token directory', () => {
 assert.throws(() => buildDevEnv({},guardian,owners,'not-absolute'),/DEV_ACCOUNT_SELECTION_INVALID/);
 assert.throws(() => buildDevEnv({},guardian,[owners[0],{...owners[1],emailVerified:false}], '/tmp/mungtheland-dev-links'),/DEV_ACCOUNT_SELECTION_INVALID/);
});
