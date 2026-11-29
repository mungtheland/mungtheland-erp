'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

let spreadsheetOpens = 0;
let lockCalls = 0;
let writes = 0;
const context = {
  Date, Number, String, Boolean, Object, Array, Math, JSON, Error,
  LockService: { getScriptLock() { lockCalls++; return { waitLock() {}, releaseLock() {} }; } },
  mdCheckSetup() { spreadsheetOpens++; },
  mdSheet_() { spreadsheetOpens++; return {}; },
  mdAppend_() { writes++; }
};
vm.createContext(context);
vm.runInContext(fs.readFileSync('src/Passes.js', 'utf8'), context, { filename: 'src/Passes.js' });

assert.throws(() => context.mdMarkPassPaid('SYNTH-PASS-1', true), /PAYMENT_CONFIRMATION_BLOCKED/);
assert.throws(() => context.mdMarkPassPaid({ passId: 'SYNTH-PASS-1', confirmed: true }), /PAYMENT_CONFIRMATION_BLOCKED/);
assert.throws(() => context.mdRegisterPass({ paymentStatus: '완료', confirmPaid: true }), /PASS_ISSUANCE_BLOCKED/);
assert.throws(() => context.mdRegisterPass({ paymentStatus: '미결제' }), /PASS_ISSUANCE_BLOCKED/);
assert.equal(lockCalls, 0, 'fail-closed guards must run before lock acquisition');
assert.equal(spreadsheetOpens, 0, 'fail-closed guards must run before spreadsheet access');
assert.equal(writes, 0, 'no payment or issuance data may be written');

const ui = fs.readFileSync('src/Index.html', 'utf8');
assert.doesNotMatch(ui, /\.mdMarkPassPaid\s*\(/, 'browser must not call legacy boolean payment confirmation');
assert.match(ui, /공동사업자 인증·증빙 연동 전 결제확인 차단/);
console.log('PASS: legacy client-boolean payment confirmation and unverified issuance fail closed before any storage access');
