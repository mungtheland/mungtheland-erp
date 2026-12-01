'use strict';
// DEV-only in-memory atomic settlement rehearsal.
// NOT a payment writer, not a bank/card verifier and never a pass issuer.
// This module contains no Google/Firestore/Sheets or HTTP write adapters.
const {createHash}=require('node:crypto');
const PROJECT='mungtheland-guardian-test';
const ID=/^[A-Za-z0-9._:-]{8,160}$/;
const METHODS=new Set(['BANK_TRANSFER','CARD_TERMINAL']);
const blocked=reason=>Object.freeze({status:'BLOCKED',reason,writes:0,paymentEligible:false,passIssuable:false});
const hash=(type,value)=>createHash('sha256').update('MUNGTHELAND-DEV-PAYMENT-V1\0'+type+'\0'+value).digest('hex');
function confirmShape(plan){
 if(!plan||plan.status!=='PLAN_ONLY'||plan.writes!==0||
  !plan.evidence||plan.evidence.status!=='COMPLETED')return false;
 const e=plan.evidence;
 return ['requestId','applicationId','passId','providerReference','decisionId','confirmedBy']
  .every(k=>typeof e[k]==='string'&&ID.test(e[k]))&&
  METHODS.has(e.paymentMethod)&&Number.isSafeInteger(e.amount)&&e.amount>0&&
  typeof e.confirmedAt==='string'&&Number.isFinite(Date.parse(e.confirmedAt))&&
  /^[0-9]{4}-[0-9]{2}-[0-9]{2}T/.test(e.confirmedAt);
}
function buildUniqueKeys(evidence){
 return Object.freeze({
  request:hash('request',evidence.requestId),
  application:hash('application',evidence.applicationId),
  pass:hash('pass',evidence.passId),
  providerReference:hash('providerReference',evidence.paymentMethod+':'+evidence.providerReference)
 });
}
function digestEvidence(e){
 // A retry may generate a different server timestamp/decisionId or be performed
 // by the other co-owner. Bind replay to immutable payment intent instead.
 return hash('payment-intent',JSON.stringify([
  e.requestId,e.applicationId,e.passId,e.paymentMethod,
  e.providerReference,e.amount
 ]));
}
/**
 * Volatile, serializable in-memory backend for tests. Never persists an event.
 * This models what a real backend must enforce using Firestore transactions or
 * another DB with atomic uniqueness constraints across ALL four keys.
 */
function createInMemoryDevPaymentAtomicStore(){
 const indexes=new Map(),records=new Map();
 let queue=Promise.resolve();
 async function reserve({keys,digest,requestKey}){
  const prior=queue;
  let release;
  queue=new Promise(resolve=>{release=resolve;});
  await prior;
  try{
   const priorRequest=records.get(requestKey);
   if(priorRequest){
    return priorRequest.digest===digest?Object.freeze({kind:'REPLAY'}):Object.freeze({kind:'CONFLICT'});
   }
   for(const key of Object.values(keys))if(indexes.has(key))return Object.freeze({kind:'CONFLICT'});
   records.set(requestKey,{digest,keys});
   for(const key of Object.values(keys))indexes.set(key,requestKey);
   return Object.freeze({kind:'SIMULATED_CREATE'});
  }finally{release();}
 }
 return Object.freeze({kind:'IN_MEMORY_DEV_SIMULATION',reserve,
  inspectCount(){return records.size;}});
}
function createDevPaymentAtomicRehearsal({projectId,store}={}){
 if(projectId!==PROJECT||store?.kind!=='IN_MEMORY_DEV_SIMULATION'||
  typeof store.reserve!=='function')throw Error('DEV_SIMULATION_STORE_REQUIRED');
 return Object.freeze({async simulate({environment,policyPlan}={}){
  if(environment!=='DEV')return blocked('DEV_ONLY');
  if(!confirmShape(policyPlan))return blocked('TRUSTED_POLICY_PLAN_REQUIRED');
  const e=policyPlan.evidence;
  const keys=buildUniqueKeys(e),digest=digestEvidence(e);
  try{
   const result=await store.reserve({keys,digest,requestKey:keys.request});
   if(result?.kind==='SIMULATED_CREATE')
    return Object.freeze({status:'SIMULATED_CREATE',simulatedWrites:1,writes:0,
     paymentEligible:false,passIssuable:false});
   if(result?.kind==='REPLAY')
    return Object.freeze({status:'SIMULATED_REPLAY',simulatedWrites:0,writes:0,
     paymentEligible:false,passIssuable:false});
   if(result?.kind==='CONFLICT')return blocked('DUPLICATE_PAYMENT_REFERENCE_OR_TARGET');
   return blocked('ATOMIC_BACKEND_RESULT_UNVERIFIED');
  }catch(_){
   // A future DB commit response may be lost AFTER writing. Never auto-retry.
   return Object.freeze({status:'NEEDS_RECONCILIATION',reason:'ATOMIC_RESULT_UNCERTAIN',
    writes:0,paymentEligible:false,passIssuable:false});
  }
 }});
}
module.exports={PROJECT,buildUniqueKeys,createInMemoryDevPaymentAtomicStore,createDevPaymentAtomicRehearsal};
