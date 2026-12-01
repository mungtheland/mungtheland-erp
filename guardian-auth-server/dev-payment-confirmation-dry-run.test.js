'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createDevPaymentConfirmationDryRun}=require('./dev-payment-confirmation-dry-run');
const owners=['OWNER-ONE','OWNER-TWO'];
const linked=Object.freeze({environment:'DEV',readOnly:true,writes:0,rows:[
 {paymentSubmissionId:'2j2Z97L',intakeSubmissionId:'o9JOLlM',
  status:'INTAKE_REFERENCE_FOUND',reason:'VERIFIED_DEV_LINK',writes:0,paymentEligible:false}
]});
const app=Object.freeze({source:'TRUSTED_ERP',status:'CONTRACTED',
 paymentSubmissionId:'2j2Z97L',intakeSubmissionId:'o9JOLlM',
 applicationId:'DEV-APP-0001',contractId:'DEV-CONTRACT-0001',
 passId:'DEV-PASS-0001',requestId:'DEV-PAYREQ-0001',approvedAmount:48000});
const contract=Object.freeze({source:'TRUSTED_ERP',status:'SIGNED',applicationId:app.applicationId,
 contractId:app.contractId,intakeSubmissionId:app.intakeSubmissionId});
const proof=Object.freeze({source:'TRUSTED_SETTLEMENT_PROOF',status:'VERIFIED',
 verifiedByServer:true,applicationId:app.applicationId,receiptId:'DEV-RECEIPT-0001',
 verificationReference:'DEV-VERIFY-0001',paymentMethod:'BANK_TRANSFER',
 providerReference:'DEV-BANK-RECEIPT-A1',amount:48000});
const history=Object.freeze({source:'TRUSTED_PAYMENT_LEDGER',completeness:'COMPLETE',
 applicationId:app.applicationId,events:[]});
function fixture(overrides={}){
 const calls=[];
 const ports={
  partnerSubjectIds:owners,
  authenticate:async token=>{calls.push('auth');return token==='valid-firebase-token'?
    {verified:true,status:'active',role:'co-owner',subjectId:owners[0]}:
    {verified:false,status:'inactive',role:'guest',subjectId:'NONOWNER'};},
  readLinkedPayments:async()=>{calls.push('link');return linked;},
  loadTrustedApplication:async id=>{calls.push('app');return id===app.paymentSubmissionId?app:null;},
  loadSignedContract:async id=>{calls.push('contract');return id===app.applicationId?contract:null;},
  loadVerifiedSettlement:async id=>{calls.push('proof');return id===app.applicationId?proof:null;},
  loadPaymentHistory:async id=>{calls.push('history');return id===app.applicationId?history:null;},
  now:()=>{calls.push('now');return '2026-12-01T05:00:00.000Z';},
  decisionIdFactory:()=>{calls.push('decision');return 'DEV-DECISION-0001';},
  ...overrides
 };
 const service=createDevPaymentConfirmationDryRun(ports);
 const input={idToken:'valid-firebase-token',paymentSubmissionId:'2j2Z97L'};
 return {service,calls,input,inspect:()=>service.inspect(input)};
}
test('independently verified ERP, contract, receipt, history produce only a no-write plan',async()=>{
 const f=fixture();const x=await f.inspect();
 assert.equal(x.status,'PLAN_ONLY');assert.equal(x.reason,'TRUSTED_EVIDENCE_PREFLIGHT_ONLY');
 assert.equal(x.paymentSubmissionId,'2j2Z97L');assert.equal(x.intakeSubmissionId,'o9JOLlM');
 assert.equal(x.applicationId,'DEV-APP-0001');assert.equal(x.approvedAmount,48000);
 assert.equal(x.paymentEligible,false);assert.equal(x.passIssuable,false);
 assert.equal(x.approvalPerformed,false);assert.equal(x.writes,0);
 assert.equal(JSON.stringify(x).includes('DEV-BANK-RECEIPT-A1'),false);
 assert.deepEqual(f.calls,['auth','link','app','contract','proof','history','now','decision']);
});
test('missing trusted evidence readers block only after verifying co-owner and DEV link',async()=>{
 const f=fixture({loadSignedContract:null});const x=await f.inspect();
 assert.equal(x.status,'BLOCKED');assert.equal(x.reason,'TRUSTED_ERP_EVIDENCE_PORTS_REQUIRED');
 assert.equal(x.writes,0);assert.deepEqual(f.calls,['auth','link']);
});
test('missing authenticator blocks before any DEV read',async()=>{
 const f=fixture({authenticate:null});const x=await f.inspect();
 assert.equal(x.status,'BLOCKED');assert.equal(x.reason,'PREFLIGHT_NOT_CONFIGURED');
 assert.equal(x.writes,0);assert.deepEqual(f.calls,[]);
});
test('absent or unverified Firebase co-owner token is blocked before any source read',async()=>{
 const f=fixture();
 const a=await f.service.inspect({...f.input,idToken:''});
 assert.equal(a.reason,'TRUSTED_AUTHENTICATION_REQUIRED');assert.deepEqual(f.calls,[]);
 const b=await f.service.inspect({...f.input,idToken:'not-a-real-token'});
 assert.equal(b.reason,'CO_OWNER_PERMISSION_REQUIRED');assert.deepEqual(f.calls,['auth']);
});
test('request cannot supply amount, method, approval flag, or ERP application id',async()=>{
 const f=fixture();
 for(const extra of [{amount:1},{applicationId:app.applicationId},{confirmed:true},{paymentMethod:'CARD_TERMINAL'}]){
  const x=await f.service.inspect({...f.input,...extra});
  assert.equal(x.reason,'DEV_REQUEST_INVALID');
 }
 assert.deepEqual(f.calls,[]);
});
test('production, missing, duplicate and non-verified linked submissions fail closed',async()=>{
 const cases=[
  {environment:'PROD',readOnly:true,writes:0,rows:linked.rows},
  {...linked,rows:[]},
  {...linked,rows:[linked.rows[0],linked.rows[0]]},
  {...linked,rows:[{...linked.rows[0],status:'NEEDS_REVIEW'}]},
  {...linked,rows:[{...linked.rows[0],paymentEligible:true}]}
 ];
 for(const value of cases){
  const f=fixture({readLinkedPayments:async()=>value});
  const x=await f.inspect();assert.equal(x.status,'BLOCKED');
  assert.equal(x.paymentEligible,false);assert.equal(x.writes,0);
 }
});
test('unapproved or cross-linked ERP application is blocked',async()=>{
 for(const value of [
  {...app,status:'RECEIVED'},
  {...app,source:'TALLY_FORM'},
  {...app,intakeSubmissionId:'OTHER-INTAKE'},
  {...app,paymentSubmissionId:'OTHER-PAYMENT'},
  {...app,approvedAmount:0},
  null
 ]){
  const f=fixture({loadTrustedApplication:async()=>value});
  assert.equal((await f.inspect()).reason,'TRUSTED_ERP_APPROVAL_REQUIRED');
 }
});
test('unsigned contract or mismatched contract is blocked',async()=>{
 for(const value of [
  {...contract,status:'PENDING'},
  {...contract,applicationId:'OTHER-APP'},
  {...contract,contractId:'OTHER-CONTRACT'},
  {...contract,intakeSubmissionId:'OTHER-INTAKE'},null
 ]){
  const f=fixture({loadSignedContract:async()=>value});
  assert.equal((await f.inspect()).reason,'SIGNED_CONTRACT_REQUIRED');
 }
});
test('Tally cash-on-site choice alone and unsigned/self-declared receipts cannot prove payment',async()=>{
 for(const value of [
  {...proof,paymentMethod:'CASH_ON_SITE'},
  {...proof,source:'TALLY_FORM'},
  {...proof,verifiedByServer:false},
  {...proof,status:'SUBMITTED'},
  {...proof,amount:47000},
  {...proof,receiptId:''},
  null
 ]){
  const f=fixture({loadVerifiedSettlement:async()=>value});
  assert.equal((await f.inspect()).reason,'INDEPENDENT_SETTLEMENT_VERIFICATION_REQUIRED');
 }
});
test('payment ledger must be independently complete and identify same application',async()=>{
 for(const value of [
  {...history,completeness:'PARTIAL'},
  {...history,source:'UNTRUSTED_SHEET'},
  {...history,applicationId:'OTHER-APP'},
  {...history,events:null},
  null
 ]){
  const f=fixture({loadPaymentHistory:async()=>value});
  assert.equal((await f.inspect()).reason,'COMPLETE_PAYMENT_HISTORY_REQUIRED');
 }
});
test('same request replay and reused provider reference never cause second payment confirmation',async()=>{
 const completed={requestId:app.requestId,applicationId:app.applicationId,
  passId:app.passId,paymentMethod:proof.paymentMethod,
  providerReference:proof.providerReference,amount:proof.amount,
  status:'COMPLETED',confirmedBy:owners[0],confirmedAt:'2026-12-01T04:00:00.000Z',
  decisionId:'DEV-DECISION-PAST'};
 const f=fixture({loadPaymentHistory:async()=>({...history,events:[completed]})});
 assert.equal((await f.inspect()).reason,'PREVIOUS_CONFIRMATION_REQUIRES_RECONCILIATION');
 const g=fixture({loadPaymentHistory:async()=>({...history,events:[{...completed,requestId:'DIFFERENT-REQUEST'}]})});
 assert.equal((await g.inspect()).reason,'PROVIDER_REFERENCE_ALREADY_USED');
});
test('unsupported, inconsistent or high-risk receipt reference fails existing security plan',async()=>{
 const f=fixture({loadVerifiedSettlement:async()=>({...proof,providerReference:'1234 5678 9012 3456'})});
 assert.equal((await f.inspect()).reason,'REFERENCE_MAY_CONTAIN_ACCOUNT_OR_CARD_NUMBER');
});
test('trusted data source outage fails closed',async()=>{
 const f=fixture({readLinkedPayments:async()=>{throw Error('SOURCE_UNAVAILABLE');}});
 const result=await f.inspect();assert.equal(result.reason,'TRUSTED_READ_UNAVAILABLE');
 assert.equal(result.writes,0);
});

test('DEV evidence event check blocks missing events after authenticated link, before ERP adapters',async()=>{
 const f=fixture({
  loadTrustedApplication:null,
  inspectEvidenceEvents:async id=>{
   f.calls.push('event');
   assert.equal(id,'2j2Z97L');
   return {status:'BLOCKED',reason:'DEV_SETTLEMENT_EVIDENCE_ABSENT',
    verifiedSettlement:false,readOnly:true,writes:0,paymentEligible:false,passIssuable:false};
  }
 });
 const result=await f.inspect();
 assert.equal(result.status,'BLOCKED');
 assert.equal(result.reason,'DEV_SETTLEMENT_EVIDENCE_ABSENT');
 assert.equal(result.writes,0);
 assert.deepEqual(f.calls,['auth','link','event']);
});
test('a present DEV evidence event is not proof of settled payment',async()=>{
 const f=fixture({
  loadVerifiedSettlement:null,
  inspectEvidenceEvents:async()=>({status:'BLOCKED',
   reason:'DEV_SETTLEMENT_EVENT_INDEPENDENT_PROOF_REQUIRED',
   verifiedSettlement:false,readOnly:true,writes:0,
   paymentEligible:false,passIssuable:false})
 });
 const result=await f.inspect();
 assert.equal(result.reason,'DEV_SETTLEMENT_EVENT_INDEPENDENT_PROOF_REQUIRED');
 assert.equal(result.paymentEligible,false);
 assert.equal(result.passIssuable,false);
});
test('forged event reader readiness can never unlock a confirmation',async()=>{
 for(const over of [
  {status:'VERIFIED'},
  {verifiedSettlement:true},
  {writes:1},
  {paymentEligible:true},
  {passIssuable:true},
  {readOnly:false}
 ]){
  const f=fixture({
   inspectEvidenceEvents:async()=>({
    status:'BLOCKED',reason:'DEV_SETTLEMENT_EVENT_INDEPENDENT_PROOF_REQUIRED',
    verifiedSettlement:false,readOnly:true,writes:0,
    paymentEligible:false,passIssuable:false,...over
   })
  });
  const result=await f.inspect();
  assert.equal(result.reason,'DEV_SETTLEMENT_EVENT_READ_INVALID');
  assert.equal(result.writes,0);
 }
});
test('missing or invalid link never reads evidence events',async()=>{
 let readEvents=0;
 const f=fixture({
  readLinkedPayments:async()=>({...linked,rows:[]}),
  inspectEvidenceEvents:async()=>{readEvents++;return null;}
 });
 const result=await f.inspect();
 assert.equal(result.reason,'PAYMENT_SUBMISSION_NOT_UNIQUE');
 assert.equal(readEvents,0);
});
