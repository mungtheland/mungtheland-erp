'use strict';
// SYNTHETIC ONLY: no route, no network, no ERP writes.
// Default memory ledger is non-durable; optional local SQLite rehearsal
// does not establish live or production replay protection.
const {createHash}=require('node:crypto');
const {createDevLinkTokenGenerator}=require('./tally-payment-intake-token-crypto');
const {INTAKE_FORM_ID,PAYMENT_FORM_ID}=require('./dev-tally-test-only-pair-readonly');
const TTL_MS=30*60*1000;
const validId=x=>typeof x==='string'&&x.length>=1&&x.length<=160&&
 !/[^A-Za-z0-9_-]/.test(x);
const validToken=x=>typeof x==='string'&&x.length===43&&
 !/[^A-Za-z0-9_-]/.test(x);
const validTime=x=>Number.isSafeInteger(x)&&x>=0&&x<=Number.MAX_SAFE_INTEGER-TTL_MS;
const hash=token=>createHash('sha256').update('DEV_TEST_ONLY_LINK_V1\0'+token,'utf8').digest('hex');
const fingerprint=(kind,id)=>hash(kind+'\0'+id);
function memoryLedger(){
 const tokens=new Map(),intakes=new Set(),payments=new Set();
 return Object.freeze({
  reserve(key,record){
   if(intakes.has(record.intakeKey))return 'INTAKE_ALREADY_RESERVED';
   if(tokens.has(key))return 'TOKEN_COLLISION';
   tokens.set(key,Object.freeze({...record,used:false}));
   intakes.add(record.intakeKey);return 'RESERVED';
  },
  consume(key,paymentKey,validate){
   const reason=validate(tokens.get(key));
   if(reason)return reason;
   if(payments.has(paymentKey))return 'PAYMENT_REPLAY_BLOCKED';
   tokens.set(key,Object.freeze({...tokens.get(key),used:true}));
   payments.add(paymentKey);return 'CONSUMED';
  }
 });
}
const report=(reason,extra={})=>Object.freeze({
 status:'NEEDS_REVIEW',reason,environment:'DEV_TEST_ONLY',syntheticOnly:true,
 externalWrites:0,newSpendKrw:0,durableReplayProtectionVerified:false,
 referenceWasIssuedByServerVerified:false,referenceTamperProof:false,
 referenceReplayProtected:false,authenticatedCoOwnerVerified:false,
 legallyValidContractVerified:false,independentSettlementVerified:false,
 erpApproved:false,paymentEligible:false,passIssuable:false,deploymentAllowed:false,
 simulatedIssue:false,simulatedConsumption:false,...extra
});
function createSyntheticLinkSecurity({mode,authenticate,allowedSubjectIds,
 readIntake,readPayment,now,ledger=memoryLedger()}={}){
 if(mode!=='SYNTHETIC_ONLY'||[authenticate,readIntake,readPayment,now].some(f=>typeof f!=='function')||
   typeof ledger?.reserve!=='function'||typeof ledger?.consume!=='function'||
   !Array.isArray(allowedSubjectIds)||allowedSubjectIds.length!==2||
   !allowedSubjectIds.every(validId)||new Set(allowedSubjectIds).size!==2)
  throw Error('SYNTHETIC_LINK_PORTS_REQUIRED');
 const owners=new Set(allowedSubjectIds);
 const generate=createDevLinkTokenGenerator();
 async function authorized(idToken){
  if(typeof idToken!=='string'||!idToken||idToken.length>4096)return false;
  const p=await authenticate(idToken);
  return p?.verified===true&&p.status==='active'&&p.role==='co-owner'&&owners.has(p.subjectId);
 }
 function sourceValid(x,formId,submissionId){
  return x?.environment==='DEV_TEST_ONLY'&&x.formId===formId&&
   x.submissionId===submissionId&&x.isCompleted===true&&validTime(x.submittedAtMs);
 }
 return Object.freeze({
  async issue({idToken,intakeSubmissionId}={}){
   if(!validId(intakeSubmissionId))return report('INTAKE_ID_INVALID');
   try{
    if(!await authorized(idToken))return report('CO_OWNER_PERMISSION_REQUIRED');
    const a=await readIntake(intakeSubmissionId);
    if(!sourceValid(a,INTAKE_FORM_ID,intakeSubmissionId))
     return report('INTAKE_SOURCE_UNVERIFIED');
    const token=await generate();
    if(!validToken(token))return report('TOKEN_GENERATOR_INVALID');
    const key=hash(token),issuedAt=now();
    if(!validTime(issuedAt)||issuedAt<a.submittedAtMs)return report('SERVER_TIME_INVALID');
    const outcome=ledger.reserve(key,{intakeKey:fingerprint('intake',intakeSubmissionId),
      issuedAt,expiresAt:issuedAt+TTL_MS,intakeFormId:INTAKE_FORM_ID,paymentFormId:PAYMENT_FORM_ID});
    if(outcome!=='RESERVED')return report(
     ['INTAKE_ALREADY_RESERVED','TOKEN_COLLISION'].includes(outcome)?outcome:'SYNTHETIC_ISSUE_UNAVAILABLE');
    // Synthetic bearer is returned to the simulated caller only. Never log it.
    return report('SYNTHETIC_TOKEN_ISSUED',{simulatedIssue:true,token});
   }catch(_){return report('SYNTHETIC_ISSUE_UNAVAILABLE');}
  },
  async consume({idToken,paymentSubmissionId}={}){
   if(!validId(paymentSubmissionId))return report('PAYMENT_ID_INVALID');
   try{
    if(!await authorized(idToken))return report('CO_OWNER_PERMISSION_REQUIRED');
    // Read from a trusted synthetic source port, not from request body claims.
    const p=await readPayment(paymentSubmissionId);
    if(!sourceValid(p,PAYMENT_FORM_ID,paymentSubmissionId)||
      !validId(p.intakeSubmissionId)||!validToken(p.linkToken))
     return report('PAYMENT_SOURCE_UNVERIFIED');
    const key=hash(p.linkToken),time=now();
    if(!validTime(time))return report('SERVER_TIME_INVALID');
    // Store owns the atomic check-and-consume boundary. Validation is synchronous.
    const outcome=ledger.consume(key,fingerprint('payment',paymentSubmissionId),record=>{
     if(!record)return 'TOKEN_NOT_ISSUED';
     if(record.intakeFormId!==INTAKE_FORM_ID||record.paymentFormId!==p.formId||
       record.intakeKey!==fingerprint('intake',p.intakeSubmissionId))
      return 'TOKEN_BINDING_MISMATCH';
     if(!validTime(record.issuedAt)||!Number.isSafeInteger(record.expiresAt)||
       record.expiresAt!==record.issuedAt+TTL_MS||typeof record.used!=='boolean')
      return 'TOKEN_RECORD_INVALID';
     if(time<record.issuedAt)return 'SERVER_TIME_INVALID';
     if(time>=record.expiresAt)return 'TOKEN_EXPIRED';
     if(p.submittedAtMs<record.issuedAt||p.submittedAtMs>=record.expiresAt||
       p.submittedAtMs>time)return 'PAYMENT_TIME_INVALID';
     if(record.used)return 'TOKEN_REPLAY_BLOCKED';
     return null;
    });
    if(outcome!=='CONSUMED')return report([
     'TOKEN_NOT_ISSUED','TOKEN_BINDING_MISMATCH','TOKEN_RECORD_INVALID',
     'SERVER_TIME_INVALID','TOKEN_EXPIRED','PAYMENT_TIME_INVALID',
     'TOKEN_REPLAY_BLOCKED','PAYMENT_REPLAY_BLOCKED'
    ].includes(outcome)?outcome:'SYNTHETIC_CONSUME_UNAVAILABLE');
    return report('SYNTHETIC_TOKEN_CONSUMED',{simulatedConsumption:true});
   }catch(_){return report('SYNTHETIC_CONSUME_UNAVAILABLE');}
  }
 });
}
module.exports={TTL_MS,createSyntheticLinkSecurity};
