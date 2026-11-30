'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'payment-dev-review-cas.gs'),'utf8');
const HEADERS=['sourceSubmissionId','paymentRequestId','applicationId','contractId','productId','catalogVersion','linkStatus','reviewReason','updatedAtServer'];
const ID='1bnBBzAEOKxk_YnSKKMpCL5iBYLT9-I8Op51N8W37Z2k';
function fixture(options={}){
 const state={rows:[HEADERS.slice(),['xVG4R95','','','','','','NEEDS_REVIEW','ERP IDs missing','']],writes:0,locked:false,released:false};
 const sheet={
  getLastRow:()=>state.rows.length,
  getRange(r,c,h,w){return {
   getValues:()=>state.rows.slice(r-1,r-1+h).map(row=>row.slice(c-1,c-1+w)),
   setValues(values){state.writes++;state.rows[r-1]=values[0].slice();}
  };}
 };
 const sandbox={
  LockService:{getScriptLock:()=>({tryLock:()=>{state.locked=true;return options.lockUnavailable!==true;},releaseLock:()=>{state.released=true;}})},
  SpreadsheetApp:{openById:(id)=>{assert.equal(id,ID);return {getSheetByName:name=>name==='DEV_ID_연결검토'?sheet:null};},flush:()=>{}}
 };
 vm.createContext(sandbox);vm.runInContext(source,sandbox);
 const expected=state.rows[1].slice();
 const row=expected.slice();row[2]='APP-TEST';row[3]='CON-TEST';row[6]='LINKED';row[7]='';row[8]='2026-11-30T00:00:00.000Z';
 const request={spreadsheetId:ID,sheetName:'DEV_ID_연결검토',rowIndex:2,expected,row};
 return {state,sandbox,request};
}
test('readiness probe is read-only',()=>{
 const f=fixture();const result=f.sandbox.paymentDevReviewReadinessCheck();
 assert.equal(result.status,'READ_ONLY_READY');assert.equal(result.writes,0);assert.equal(f.state.writes,0);assert.equal(f.state.released,true);
});
test('valid trusted CAS updates once',()=>{
 const f=fixture();assert.equal(f.sandbox.paymentDevCasRow_(f.request),true);
 assert.equal(f.state.writes,1);assert.equal(f.state.rows[1][6],'LINKED');
 assert.equal(f.sandbox.paymentDevCasRow_(f.request),false);
 assert.equal(f.state.writes,1);
});
test('stale expected row does not overwrite',()=>{
 const f=fixture();f.state.rows[1][7]='manual review';
 assert.equal(f.sandbox.paymentDevCasRow_(f.request),false);assert.equal(f.state.writes,0);
});
test('duplicate ERP target prevents mutation',()=>{
 const f=fixture();f.state.rows.push(['OTHER','','APP-TEST','','','','LINKED','','']);
 assert.throws(()=>f.sandbox.paymentDevCasRow_(f.request),/DUPLICATE_ERP_ID/);
 assert.equal(f.state.writes,0);
});
test('production destination and invalid transition rejected',()=>{
 const f=fixture();f.request.spreadsheetId='production';
 assert.throws(()=>f.sandbox.paymentDevCasRow_(f.request),/INPUT_INVALID/);
 f.request.spreadsheetId=ID;f.request.row[6]='PAYMENT_APPROVED';
 assert.throws(()=>f.sandbox.paymentDevCasRow_(f.request),/TRANSITION_INVALID/);
 assert.equal(f.state.writes,0);
});
test('lock failure prevents mutation',()=>{
 const f=fixture({lockUnavailable:true});
 assert.throws(()=>f.sandbox.paymentDevCasRow_(f.request),/LOCK_UNAVAILABLE/);
 assert.equal(f.state.writes,0);
});

test('duplicate submission prevents mutation',()=>{
 const f=fixture();
 f.state.rows.push(['xVG4R95','','','','','','NEEDS_REVIEW','','']);
 assert.throws(()=>f.sandbox.paymentDevCasRow_(f.request),/DUPLICATE_SUBMISSION/);
 assert.equal(f.state.writes,0);
});
test('readiness detects modified review status without writing',()=>{
 const f=fixture();
 f.state.rows[1][6]='LINKED';
 assert.throws(()=>f.sandbox.paymentDevReviewReadinessCheck(),/EXPECTED_REVIEW_STATE_MISSING/);
 assert.equal(f.state.writes,0);
});
test('schema mismatch prevents mutation',()=>{
 const f=fixture();
 f.state.rows[0][0]='unexpected';
 assert.throws(()=>f.sandbox.paymentDevCasRow_(f.request),/SCHEMA_MISMATCH/);
 assert.equal(f.state.writes,0);
});
