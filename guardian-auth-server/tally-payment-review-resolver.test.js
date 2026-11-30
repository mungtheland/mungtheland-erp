'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {DEV_FORM_ID,DEV_SPREADSHEET_ID}=require('./tally-payment-link-preflight');
const {HEADERS,SHEET_NAME}=require('./tally-payment-link-writer');
const {createDevPaymentReviewResolver}=require('./tally-payment-review-resolver');
function fixture(options={}) {
 const row=['xVG4R95','','','','','','NEEDS_REVIEW','ERP ID missing',''];
 const state={rows:[row],writes:0};
 const ports={
  spreadsheetId:DEV_SPREADSHEET_ID,sheetName:SHEET_NAME,
  atomicCompareAndSetVerified:true,distributedLockVerified:true,
  partnerSubjectIds:['owner-A','owner-B'],
  lock:{runExclusive:fn=>fn()},
  authenticate:async()=>options.unauthorized?{verified:false}:{verified:true,status:'active',role:'co-owner',subjectId:'owner-A'},
  readSnapshot:async()=>({headers:[...HEADERS],rows:state.rows.map(r=>[...r])}),
  loadApplication:async()=>options.noErp?null:{source:'TRUSTED_ERP',status:'APPROVED',applicationId:'APP-TEST',contractId:'CON-TEST'},
  loadContract:async()=>({source:'TRUSTED_ERP',status:'SIGNED',applicationId:'APP-TEST',contractId:'CON-TEST'}),
  now:()=> '2026-11-30T00:00:00.000Z',
  updateRowIfUnchanged:async({rowIndex,expected,row})=>{
   if(options.lostResponse){state.rows[rowIndex-2]=row;state.writes++;throw Error('response lost');}
   if(JSON.stringify(Array.from({length:9},(_,i)=>state.rows[rowIndex-2][i]??''))!==JSON.stringify(expected))return false;
   state.rows[rowIndex-2]=row;state.writes++;return true;
  }
 };
 const submission={environment:'DEV',formId:DEV_FORM_ID,spreadsheetId:DEV_SPREADSHEET_ID,submissionId:'xVG4R95'};
 return {state,ports,submission,run:()=>createDevPaymentReviewResolver(ports).resolve({submission,idToken:'synthetic-token'})};
}
test('resolves existing review in place without approving payment',async()=>{const f=fixture();const r=await f.run();assert.equal(r.status,'LINKED');assert.equal(r.paymentEligible,false);assert.equal(f.state.rows.length,1);assert.equal(f.state.writes,1);});
test('missing ERP mapping leaves review untouched',async()=>{const f=fixture({noErp:true});assert.equal((await f.run()).reason,'ERP_APPLICATION_CONTRACT_UNVERIFIED');assert.equal(f.state.writes,0);});
test('unauthorized principal cannot write',async()=>{const f=fixture({unauthorized:true});assert.equal((await f.run()).reason,'CO_OWNER_PERMISSION_REQUIRED');assert.equal(f.state.writes,0);});
test('duplicate review rows block',async()=>{const f=fixture();f.state.rows.push([...f.state.rows[0]]);assert.equal((await f.run()).reason,'DUPLICATE_SUBMISSION_HISTORY');assert.equal(f.state.writes,0);});
test('already linked row is not overwritten',async()=>{const f=fixture();f.state.rows[0][6]='LINKED';assert.equal((await f.run()).reason,'ALREADY_LINKED_REQUIRES_SEPARATE_VERIFICATION');assert.equal(f.state.writes,0);});
test('lost update response needs reconciliation',async()=>{const f=fixture({lostResponse:true});assert.equal((await f.run()).status,'NEEDS_RECONCILIATION');assert.equal(f.state.writes,1);});
test('production source rejected',async()=>{const f=fixture();f.submission.formId='production';assert.equal((await f.run()).reason,'DEV_SOURCE_UNVERIFIED');assert.equal(f.state.writes,0);});

test('rejects unverified atomicity or non-distributed locks',async()=>{
 const f=fixture();
 f.ports.atomicCompareAndSetVerified=false;
 assert.equal((await createDevPaymentReviewResolver(f.ports).resolve({submission:f.submission,idToken:'synthetic-token'})).reason,'REVIEW_RESOLVER_NOT_CONFIGURED');
 f.ports.atomicCompareAndSetVerified=true;
 f.ports.distributedLockVerified=false;
 assert.equal((await createDevPaymentReviewResolver(f.ports).resolve({submission:f.submission,idToken:'synthetic-token'})).reason,'REVIEW_RESOLVER_NOT_CONFIGURED');
 assert.equal(f.state.writes,0);
});
