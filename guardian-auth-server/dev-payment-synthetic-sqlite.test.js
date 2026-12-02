'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {mkdtempSync,rmSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {PROJECT,createDevPaymentAtomicRehearsal}=require('./dev-payment-atomic-rehearsal');
const {createSyntheticPaymentSqliteStore}=require('./dev-payment-synthetic-sqlite');

const first={
 requestId:'SYNTH-REQUEST-1',applicationId:'SYNTH-APP-1',passId:'SYNTH-PASS-1',
 providerReference:'SYNTH-RECEIPT-1',decisionId:'SYNTH-DECISION-1',confirmedBy:'SYNTH-OWNER-1',
 confirmedAt:'2026-12-07T00:00:00Z',paymentMethod:'BANK_TRANSFER',amount:9500,status:'COMPLETED'
};
const second={...first,requestId:'SYNTH-REQUEST-2',applicationId:'SYNTH-APP-2',
 passId:'SYNTH-PASS-2',providerReference:'SYNTH-RECEIPT-2'};
function connect(db){
 const store=createSyntheticPaymentSqliteStore({db,mode:'TEST_ONLY_SYNTHETIC'});
 const rehearsal=createDevPaymentAtomicRehearsal({projectId:PROJECT,store});
 return evidence=>rehearsal.simulate({environment:'DEV',policyPlan:{status:'PLAN_ONLY',writes:0,evidence}});
}
test('durable replay and all four uniqueness keys survive independent connections and reopen',async()=>{
 const root=mkdtempSync(join(tmpdir(),'erp-synthetic-payment-'));
 try{
  const filename=join(root,'payment.sqlite');
  let db=new DatabaseSync(filename);
  try{
   const reserve=connect(db);
   assert.equal((await reserve(first)).status,'SIMULATED_CREATE');
  }finally{db.close();}
  db=new DatabaseSync(filename);
  const peer=new DatabaseSync(filename);
  try{
   const reserve=connect(db),other=connect(peer);
   assert.equal((await other(first)).status,'SIMULATED_REPLAY');
   for(const key of ['requestId','applicationId','passId','providerReference']){
    const blocked=await other({...second,[key]:first[key],paymentMethod:'CARD_TERMINAL'});
    assert.equal(blocked.reason,'DUPLICATE_PAYMENT_REFERENCE_OR_TARGET');
    assert.equal(blocked.passIssuable,false);
   }
   const results=await Promise.all([reserve(second),other(second)]);
   assert.deepEqual(results.map(result=>result.status),['SIMULATED_CREATE','SIMULATED_REPLAY']);
   assert.equal(db.prepare('SELECT count(*) AS count FROM synthetic_payment_reservations').get().count,2);
  }finally{peer.close();db.close();}
 }finally{rmSync(root,{recursive:true,force:true});}
});
