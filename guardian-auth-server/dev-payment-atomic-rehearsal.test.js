'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createPartnerPaymentConfirmationPlan}=require('./partner-payment-security');
const {
 createInMemoryDevPaymentAtomicStore,createDevPaymentAtomicRehearsal,buildUniqueKeys
}=require('./dev-payment-atomic-rehearsal');
const PROJECT='mungtheland-guardian-test';
const owners=['DEV-COOWNER-0001','DEV-COOWNER-0002'];
function policy(overrides={}){
 const app='DEV-APPLICATION-001';
 const request={
  requestId:'DEV-REQUEST-0001',applicationId:app,passId:'DEV-PASS-0001',
  paymentMethod:'BANK_TRANSFER',providerReference:'DEV-PROVIDER-REF-0001',amount:48000,
  ...overrides
 };
 return createPartnerPaymentConfirmationPlan({
  authenticatedPrincipal:{verified:true,status:'active',role:'co-owner',subjectId:owners[0]},
  partnerSubjectIds:owners,request,
  application:{applicationId:request.applicationId,status:'CONTRACTED',approvedAmount:request.amount},
  existingEvidence:[],now:()=> '2026-12-01T05:00:00.000Z',
  decisionIdFactory:()=> 'DEV-DECISION-0001'
 });
}
function fixture(){
 const store=createInMemoryDevPaymentAtomicStore();
 return {store,service:createDevPaymentAtomicRehearsal({projectId:PROJECT,store})};
}
test('valid plan only rehearses in memory, without actual payment or pass writes',async()=>{
 const f=fixture(),result=await f.service.simulate({environment:'DEV',policyPlan:policy()});
 assert.equal(result.status,'SIMULATED_CREATE');
 assert.equal(result.simulatedWrites,1);
 assert.equal(result.writes,0);
 assert.equal(result.paymentEligible,false);
 assert.equal(result.passIssuable,false);
 assert.equal(f.store.inspectCount(),1);
});
test('simultaneous identical requests create one simulated event and replay the rest',async()=>{
 const f=fixture();const req={environment:'DEV',policyPlan:policy()};
 const results=await Promise.all(Array.from({length:40},()=>f.service.simulate(req)));
 assert.equal(results.filter(x=>x.status==='SIMULATED_CREATE').length,1);
 assert.equal(results.filter(x=>x.status==='SIMULATED_REPLAY').length,39);
 assert.ok(results.every(x=>x.writes===0&&x.paymentEligible===false&&x.passIssuable===false));
 assert.equal(f.store.inspectCount(),1);
});
test('retry from the other co-owner with new timestamp and decision ID stays idempotent',async()=>{
 const f=fixture(),first=policy();
 const later={...first,evidence:{...first.evidence,
  confirmedBy:owners[1],confirmedAt:'2026-12-01T06:10:00.000Z',
  decisionId:'DEV-DECISION-0002'}};
 assert.equal((await f.service.simulate({environment:'DEV',policyPlan:first})).status,'SIMULATED_CREATE');
 assert.equal((await f.service.simulate({environment:'DEV',policyPlan:later})).status,'SIMULATED_REPLAY');
 assert.equal(f.store.inspectCount(),1);
});
test('same provider reference reused across different requests and applications is blocked',async()=>{
 const f=fixture();
 assert.equal((await f.service.simulate({environment:'DEV',policyPlan:policy()})).status,'SIMULATED_CREATE');
 const second=policy({requestId:'DEV-REQUEST-0002',applicationId:'DEV-APPLICATION-002',passId:'DEV-PASS-0002'});
 assert.equal((await f.service.simulate({environment:'DEV',policyPlan:second})).reason,
  'DUPLICATE_PAYMENT_REFERENCE_OR_TARGET');
 assert.equal(f.store.inspectCount(),1);
});
test('same application cannot receive two different payment requests',async()=>{
 const f=fixture();await f.service.simulate({environment:'DEV',policyPlan:policy()});
 const second=policy({requestId:'DEV-REQUEST-0002',
  passId:'DEV-PASS-0002',providerReference:'DEV-PROVIDER-REF-0002'});
 assert.equal((await f.service.simulate({environment:'DEV',policyPlan:second})).reason,
  'DUPLICATE_PAYMENT_REFERENCE_OR_TARGET');
});
test('same pass cannot receive two different application payments',async()=>{
 const f=fixture();await f.service.simulate({environment:'DEV',policyPlan:policy()});
 const second=policy({requestId:'DEV-REQUEST-0002',
  applicationId:'DEV-APPLICATION-002',providerReference:'DEV-PROVIDER-REF-0002'});
 assert.equal((await f.service.simulate({environment:'DEV',policyPlan:second})).reason,
  'DUPLICATE_PAYMENT_REFERENCE_OR_TARGET');
});
test('same request ID with changed details is not a replay',async()=>{
 const f=fixture();await f.service.simulate({environment:'DEV',policyPlan:policy()});
 const second=policy({passId:'DEV-PASS-0002'});
 assert.equal((await f.service.simulate({environment:'DEV',policyPlan:second})).reason,
  'DUPLICATE_PAYMENT_REFERENCE_OR_TARGET');
});
test('two separate payments with different keys simulate successfully',async()=>{
 const f=fixture();const p1=policy();
 const p2=policy({requestId:'DEV-REQUEST-0002',applicationId:'DEV-APPLICATION-002',
  passId:'DEV-PASS-0002',providerReference:'DEV-PROVIDER-REF-0002'});
 const result=await Promise.all([f.service.simulate({environment:'DEV',policyPlan:p1}),
  f.service.simulate({environment:'DEV',policyPlan:p2})]);
 assert.deepEqual(result.map(x=>x.status),['SIMULATED_CREATE','SIMULATED_CREATE']);
 assert.equal(f.store.inspectCount(),2);
});
test('no project mismatch or production environment can run a rehearsal',async()=>{
 const store=createInMemoryDevPaymentAtomicStore();
 assert.throws(()=>createDevPaymentAtomicRehearsal({projectId:'some-prod-project',store}),
  /DEV_SIMULATION_STORE_REQUIRED/);
 const f=fixture(),r=await f.service.simulate({environment:'PROD',policyPlan:policy()});
 assert.equal(r.reason,'DEV_ONLY');assert.equal(f.store.inspectCount(),0);
});
test('client-shape or unverified plans cannot reserve any key',async()=>{
 const f=fixture();
 const p=policy();
 const invalid=[
  null,{status:'APPROVED',writes:0,evidence:p.evidence},
  {...p,writes:1},
  {...p,evidence:{...p.evidence,status:'PENDING'}},
  {...p,evidence:{...p.evidence,amount:-1}},
  {...p,evidence:{...p.evidence,paymentMethod:'CASH_ON_SITE'}},
  {...p,evidence:{...p.evidence,requestId:'../../path'}}
 ];
 for(const plan of invalid){
  const r=await f.service.simulate({environment:'DEV',policyPlan:plan});
  assert.equal(r.reason,'TRUSTED_POLICY_PLAN_REQUIRED');
 }
 assert.equal(f.store.inspectCount(),0);
});
test('unknown simulated backend status fails closed',async()=>{
 const service=createDevPaymentAtomicRehearsal({projectId:PROJECT,store:{
  kind:'IN_MEMORY_DEV_SIMULATION',reserve:async()=>({kind:'UNEXPECTED'})}});
 const r=await service.simulate({environment:'DEV',policyPlan:policy()});
 assert.equal(r.reason,'ATOMIC_BACKEND_RESULT_UNVERIFIED');
 assert.equal(r.writes,0);
});
test('uncertain transactional response requires reconciliation without automatic retry',async()=>{
 let calls=0;
 const service=createDevPaymentAtomicRehearsal({projectId:PROJECT,store:{
  kind:'IN_MEMORY_DEV_SIMULATION',reserve:async()=>{calls++;throw Error('COMMIT_RESPONSE_LOST');}
 }});
 const r=await service.simulate({environment:'DEV',policyPlan:policy()});
 assert.equal(r.status,'NEEDS_RECONCILIATION');
 assert.equal(r.reason,'ATOMIC_RESULT_UNCERTAIN');
 assert.equal(r.writes,0);assert.equal(calls,1);
});
test('unique keys are hashes and never expose provider references',()=>{
 const p=policy();
 const keys=buildUniqueKeys(p.evidence);
 assert.equal(Object.keys(keys).length,4);
 assert.ok(Object.values(keys).every(s=>/^[a-f0-9]{64}$/.test(s)));
 assert.equal(JSON.stringify(keys).includes(p.evidence.providerReference),false);
 assert.equal(new Set(Object.values(keys)).size,4);
});

test('the same provider reference cannot be reserved under another payment method',async()=>{
 const f=fixture();
 await f.service.simulate({environment:'DEV',policyPlan:policy()});
 const second=policy({requestId:'DEV-REQUEST-0002',applicationId:'DEV-APPLICATION-002',
  passId:'DEV-PASS-0002',paymentMethod:'CARD_TERMINAL'});
 assert.equal((await f.service.simulate({environment:'DEV',policyPlan:second})).reason,
  'DUPLICATE_PAYMENT_REFERENCE_OR_TARGET');
 assert.equal(f.store.inspectCount(),1);
});
