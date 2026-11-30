'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { DEV_FORM_ID, DEV_SPREADSHEET_ID } = require('./tally-payment-link-preflight');
const { SHEET_NAME, HEADERS, createDevPaymentLinkWriter } = require('./tally-payment-link-writer');
function fixture(opts = {}) {
 const state = { rows: [], writes: 0 };
 let chain = Promise.resolve();
 const ports = {
  spreadsheetId: DEV_SPREADSHEET_ID, sheetName: SHEET_NAME,
  distributedLockVerified: true, atomicAppendVerified: true, // synthetic port guarantees only
  lock: { runExclusive(fn) { const p=chain.then(fn,fn);chain=p.then(()=>{},()=>{});return p; } },
  async readSnapshot(){ return {headers:[...HEADERS],rows:state.rows.map(r=>[...r])}; },
  async loadApplication(){ return opts.noApplication ? null : {source:'TRUSTED_ERP',status:'APPROVED',applicationId:'APP-TEST-001',contractId:'CON-TEST-001'}; },
  async loadContract(){ return {source:'TRUSTED_ERP',status:'SIGNED',applicationId:'APP-TEST-001',contractId:'CON-TEST-001'}; },
  now:()=> '2026-11-30T00:00:00.000Z',
  async appendRow({row}){ state.writes++;state.rows.push(row);if(opts.lostResponse)throw Error('lost response'); }
 };
 const submission={environment:'DEV',formId:DEV_FORM_ID,spreadsheetId:DEV_SPREADSHEET_ID,submissionId:'xVG4R95'};
 return {state,ports,submission,writer:createDevPaymentLinkWriter(ports)};
}
test('missing ERP IDs blocks writes',async()=>{const f=fixture({noApplication:true});assert.equal((await f.writer.execute({submission:f.submission})).status,'NEEDS_REVIEW');assert.equal(f.state.writes,0);});
test('trusted link writes once and replay does not write',async()=>{const f=fixture();assert.equal((await f.writer.execute({submission:f.submission})).status,'LINKED');assert.equal((await f.writer.execute({submission:f.submission})).status,'REPLAY');assert.equal(f.state.writes,1);});
test('concurrent submissions are serialized and idempotent',async()=>{const f=fixture();const r=await Promise.all([f.writer.execute({submission:f.submission}),f.writer.execute({submission:f.submission})]);assert.deepEqual(r.map(x=>x.status).sort(),['LINKED','REPLAY']);assert.equal(f.state.writes,1);});
test('unknown append outcome never automatically retries',async()=>{const f=fixture({lostResponse:true});assert.equal((await f.writer.execute({submission:f.submission})).status,'NEEDS_RECONCILIATION');assert.equal(f.state.writes,1);assert.equal((await f.writer.execute({submission:f.submission})).status,'REPLAY');assert.equal(f.state.writes,1);});
test('wrong destination or sheet schema fails closed',async()=>{const f=fixture();f.ports.spreadsheetId='production';assert.equal((await createDevPaymentLinkWriter(f.ports).execute({submission:f.submission})).reason,'DEV_WRITER_NOT_CONFIGURED');f.ports.spreadsheetId=DEV_SPREADSHEET_ID;f.ports.readSnapshot=async()=>({headers:['wrong'],rows:[]});assert.equal((await createDevPaymentLinkWriter(f.ports).execute({submission:f.submission})).reason,'LINK_SHEET_SCHEMA_INVALID');});
test('production form is blocked',async()=>{const f=fixture();f.submission.formId='production';assert.equal((await f.writer.execute({submission:f.submission})).reason,'DEV_SOURCE_UNVERIFIED');assert.equal(f.state.writes,0);});

test('live DEV review shape with null cells blocks duplicate append', async () => {
 const f=fixture();
 // Observed DEV_ID_연결검토 row 2: xVG4R95, blank IDs, NEEDS_REVIEW.
 f.state.rows.push(['xVG4R95',null,null,null,null,null,'NEEDS_REVIEW',
  'ERP applicationId/contractId 미확인; 이름·전화번호 자동 매칭 금지; 결제 승인 및 이용권 발급 차단']);
 const result=await f.writer.execute({submission:f.submission});
 assert.equal(result.status,'NEEDS_REVIEW');
 assert.equal(result.reason,'EXISTING_REVIEW_REQUIRES_RESOLUTION');
 assert.equal(f.state.writes,0);
 assert.equal(f.state.rows.length,1);
});

test('unverified distributed lock or atomic append disables writes',async()=>{
 const f=fixture();
 f.ports.distributedLockVerified=false;
 assert.equal((await createDevPaymentLinkWriter(f.ports).execute({submission:f.submission})).reason,'DEV_WRITER_NOT_CONFIGURED');
 f.ports.distributedLockVerified=true;
 f.ports.atomicAppendVerified=false;
 assert.equal((await createDevPaymentLinkWriter(f.ports).execute({submission:f.submission})).reason,'DEV_WRITER_NOT_CONFIGURED');
 assert.equal(f.state.writes,0);
});
