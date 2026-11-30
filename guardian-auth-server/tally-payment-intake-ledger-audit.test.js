'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createDevIntakeLedgerAudit}=require('./tally-payment-intake-ledger-audit');
const {SHEET_ID,SHEET_NAME,HEADERS}=require('./tally-payment-intake-ledger-reader');
function fixture(options={}){
 let reads=0;
 const audit=createDevIntakeLedgerAudit({
  allowedSubjectIds:['owner-A','owner-B'],
  authenticate:async()=>options.unauthorized?{verified:false}:{verified:true,status:'active',role:'co-owner',subjectId:'owner-A'},
  readSnapshot:async()=>{reads++;return {spreadsheetId:SHEET_ID,sheetName:SHEET_NAME,
   headers:[...HEADERS],rows:[['TEST:order:001','order:TEST-001','contract:TEST-001']]};}
 });
 return {audit,getReads:()=>reads};
}
test('authorized co-owner gets read-only NEEDS_REVIEW when no exact mapping',async()=>{
 const f=fixture();const r=await f.audit.inspect({paymentSubmissionId:'xVG4R95',idToken:'token'});
 assert.equal(r.reason,'NO_EXACT_LEDGER_REFERENCE');assert.equal(r.paymentEligible,false);
 assert.equal(r.writes,0);assert.equal(f.getReads(),1);
});
test('unauthorized principal never reads ledger',async()=>{
 const f=fixture({unauthorized:true});const r=await f.audit.inspect({paymentSubmissionId:'xVG4R95',idToken:'token'});
 assert.equal(r.reason,'CO_OWNER_PERMISSION_REQUIRED');assert.equal(f.getReads(),0);
});
test('missing authentication never reads ledger',async()=>{
 const f=fixture();const r=await f.audit.inspect({paymentSubmissionId:'xVG4R95'});
 assert.equal(r.reason,'TRUSTED_AUTHENTICATION_REQUIRED');assert.equal(f.getReads(),0);
});
