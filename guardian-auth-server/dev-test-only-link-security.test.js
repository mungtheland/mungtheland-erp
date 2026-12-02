'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createSyntheticLinkSecurity:create,TTL_MS}=require('./dev-test-only-link-security');
const {INTAKE_FORM_ID,PAYMENT_FORM_ID}=require('./dev-tally-test-only-pair-readonly');
const START=1796184000000;
function fixture(options={}){
 let time=START,reads=0;
 const records=new Map();
 const principal={verified:true,status:'active',role:'co-owner',subjectId:'owner-a'};
 const config={mode:'SYNTHETIC_ONLY',allowedSubjectIds:['owner-a','owner-b'],
  authenticate:async t=>t==='owner'?principal:t==='second'?{...principal,subjectId:'owner-b'}:null,
  now:()=>time,
  readIntake:async id=>id==='missing'?null:{environment:'DEV_TEST_ONLY',formId:INTAKE_FORM_ID,
   submissionId:id,isCompleted:true,submittedAtMs:START-1000},
  readPayment:async id=>{reads++;return records.get(id);},...options};
 const service=create(config);
 return {service,config,setTime:t=>{time=t;},reads:()=>reads,
  issue:(id='intake-a',idToken='owner')=>service.issue({idToken,intakeSubmissionId:id}),
  pay:(id='payment-a',idToken='owner')=>service.consume({idToken,paymentSubmissionId:id}),
  put:(token,id='payment-a',changes={})=>records.set(id,{
   environment:'DEV_TEST_ONLY',formId:PAYMENT_FORM_ID,submissionId:id,
   isCompleted:true,submittedAtMs:START,intakeSubmissionId:'intake-a',linkToken:token,...changes
  })};
}
function safe(r){
 assert.equal(r.status,'NEEDS_REVIEW');
 assert.equal(r.syntheticOnly,true);
 assert.equal(r.externalWrites,0);
 assert.equal(r.newSpendKrw,0);
 for(const key of ['durableReplayProtectionVerified','referenceWasIssuedByServerVerified',
  'referenceTamperProof','referenceReplayProtected','authenticatedCoOwnerVerified',
  'legallyValidContractVerified','independentSettlementVerified','erpApproved',
  'paymentEligible','passIssuable','deploymentAllowed'])assert.equal(r[key],false);
}
function blocked(r,reason){safe(r);assert.equal(r.reason,reason);assert.equal(r.simulatedConsumption,false);}
test('issued opaque token can be consumed once by second allowed owner',async()=>{
 const f=fixture(),i=await f.issue();safe(i);
 assert.equal(i.simulatedIssue,true);assert.equal(i.token.length,43);
 f.put(i.token);const r=await f.pay('payment-a','second');safe(r);
 assert.equal(r.simulatedConsumption,true);assert.equal('token' in r,false);
});
test('unapproved owner cannot issue or consume or read payment source',async()=>{
 const f=fixture();blocked(await f.issue('intake-a','stranger'),'CO_OWNER_PERMISSION_REQUIRED');
 blocked(await f.pay('payment-a','stranger'),'CO_OWNER_PERMISSION_REQUIRED');assert.equal(f.reads(),0);
});
test('missing intake evidence blocks issuance',async()=>{
 const f=fixture();blocked(await f.issue('missing'),'INTAKE_SOURCE_UNVERIFIED');
});
test('foreign or incomplete intake evidence blocked',async()=>{
 for(const changes of [{formId:'OQGrdk'},{isCompleted:false},{environment:'DEV'},{submissionId:'other'}]){
  const f=fixture({readIntake:async()=>({environment:'DEV_TEST_ONLY',formId:INTAKE_FORM_ID,
   submissionId:'intake-a',isCompleted:true,submittedAtMs:START-1000,...changes})});
  blocked(await f.issue(),'INTAKE_SOURCE_UNVERIFIED');
 }
});
test('concurrent duplicate issuance produces one token',async()=>{
 const f=fixture(),r=await Promise.all([f.issue(),f.issue()]);
 assert.equal(r.filter(x=>x.simulatedIssue).length,1);
 assert.equal(r.filter(x=>x.reason==='INTAKE_ALREADY_RESERVED').length,1);
});
test('unknown and one-character mutated tokens cannot consume',async()=>{
 const f=fixture(),i=await f.issue();
 f.put('A'.repeat(43));blocked(await f.pay(),'TOKEN_NOT_ISSUED');
 f.put((i.token[0]==='A'?'B':'A')+i.token.slice(1));blocked(await f.pay(),'TOKEN_NOT_ISSUED');
 f.put(i.token);assert.equal((await f.pay()).simulatedConsumption,true);
});
test('wrong intake binding fails without consuming legitimate token',async()=>{
 const f=fixture(),i=await f.issue();f.put(i.token,'payment-a',{intakeSubmissionId:'other'});
 blocked(await f.pay(),'TOKEN_BINDING_MISMATCH');
 f.put(i.token);assert.equal((await f.pay()).simulatedConsumption,true);
});
test('foreign, incomplete, or mismatched payment source blocked',async()=>{
 const f=fixture(),i=await f.issue();
 for(const changes of [{formId:'VpJWxM'},{environment:'DEV'},{isCompleted:false},{submissionId:'other'}]){
  f.put(i.token,'payment-a',changes);blocked(await f.pay(),'PAYMENT_SOURCE_UNVERIFIED');
 }
});
test('client supplied token or form claims cannot bypass source reader',async()=>{
 const f=fixture(),i=await f.issue();
 blocked(await f.service.consume({idToken:'owner',paymentSubmissionId:'payment-a',
  linkToken:i.token,formId:PAYMENT_FORM_ID}),'PAYMENT_SOURCE_UNVERIFIED');
});
test('expiry boundary is exclusive, with no implicit reissue',async()=>{
 const f=fixture(),i=await f.issue();f.put(i.token);f.setTime(START+TTL_MS);
 blocked(await f.pay(),'TOKEN_EXPIRED');
 blocked(await f.issue(),'INTAKE_ALREADY_RESERVED');
});
test('one millisecond before expiry can consume',async()=>{
 const f=fixture(),i=await f.issue();f.put(i.token);f.setTime(START+TTL_MS-1);
 assert.equal((await f.pay()).simulatedConsumption,true);
});
test('payment before issuance or future payment is denied',async()=>{
 const f=fixture(),i=await f.issue();
 for(const submittedAtMs of [START-1,START+1]){
  f.put(i.token,'payment-a',{submittedAtMs});blocked(await f.pay(),'PAYMENT_TIME_INVALID');
 }
});
test('clock rollback and malformed time fail closed',async()=>{
 const f=fixture(),i=await f.issue();f.put(i.token);
 for(const time of [START-1,NaN,Infinity]){f.setTime(time);blocked(await f.pay(),'SERVER_TIME_INVALID');}
});
test('same token cannot be consumed by different payment submissions concurrently',async()=>{
 const f=fixture(),i=await f.issue();f.put(i.token);f.put(i.token,'payment-b');
 const results=await Promise.all([f.pay(),f.pay('payment-b')]);
 assert.equal(results.filter(x=>x.simulatedConsumption).length,1);
 assert.equal(results.filter(x=>x.reason==='TOKEN_REPLAY_BLOCKED').length,1);
});
test('same payment cannot consume two tokens even if source changes',async()=>{
 const f=fixture(),a=await f.issue(),b=await f.issue('intake-b');
 f.put(a.token);assert.equal((await f.pay()).simulatedConsumption,true);
 f.put(b.token,'payment-a',{intakeSubmissionId:'intake-b'});
 blocked(await f.pay(),'PAYMENT_REPLAY_BLOCKED');
 f.put(b.token,'payment-b',{intakeSubmissionId:'intake-b'});
 assert.equal((await f.pay('payment-b')).simulatedConsumption,true);
});
test('same token and payment replay is not a second success',async()=>{
 const f=fixture(),i=await f.issue();f.put(i.token);
 assert.equal((await f.pay()).simulatedConsumption,true);
 blocked(await f.pay(),'TOKEN_REPLAY_BLOCKED');
});
test('new process memory cannot prove old issuance or durable replay protection',async()=>{
 const f=fixture(),i=await f.issue();f.put(i.token);
 const restarted=create(f.config);
 blocked(await restarted.consume({idToken:'owner',paymentSubmissionId:'payment-a'}),'TOKEN_NOT_ISSUED');
});
test('source and auth exceptions fail closed without exposing errors',async()=>{
 const f=fixture({readPayment:async()=>{throw Error('PRIVATE_SOURCE');}});
 blocked(await f.pay(),'SYNTHETIC_CONSUME_UNAVAILABLE');
 const g=fixture({authenticate:async()=>{throw Error('PRIVATE_AUTH');}});
 blocked(await g.issue(),'SYNTHETIC_ISSUE_UNAVAILABLE');
});
test('malformed references and non-synthetic config blocked',async()=>{
 const f=fixture();
 for(const id of [null,123,[], 'intake-a\n',' intake-a']){
  blocked(await f.issue(id),'INTAKE_ID_INVALID');
  blocked(await f.pay(id),'PAYMENT_ID_INVALID');
 }
 assert.throws(()=>create({...f.config,mode:'DEV'}));
});
