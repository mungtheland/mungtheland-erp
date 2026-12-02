'use strict';
// TEST ONLY V2: authenticated fixed GETs followed by one local consume.
// No Tally write, settlement confirmation, contract approval or ERP action.
const {PROJECT,API_VERSION,INTAKE_FORM_ID}=require('./dev-tally-test-only-pair-readonly');
const {PAYMENT_FORM_ID,parseV2Candidate}=require('./dev-test-only-v2-source');
const {PATHS,strictV2Get}=require('./dev-test-only-v2-preflight');
const {digest}=require('./dev-test-only-v2-ledger');
const DENIALS=new Set(['V2_INTAKE_SOURCE_INVALID','V2_PAYMENT_SOURCE_INVALID','V2_PAYMENT_PRECEDES_INTAKE',
 'V2_HIDDEN_SCHEMA_INVALID','V2_SCHEMA_DRIFT','V2_HIDDEN_RESPONSE_MISSING','V2_ANSWER_SHAPE_INVALID','V2_INTAKE_REFERENCE_MISMATCH']);
const LEDGER_DENIALS=new Set(['TOKEN_NOT_ISSUED','TOKEN_BINDING_MISMATCH','TOKEN_RECORD_INVALID','TOKEN_REPLAY_BLOCKED','PAYMENT_TIME_INVALID','TOKEN_EXPIRED']);
const REASONS=new Set([...DENIALS,...LEDGER_DENIALS,'V2_CO_OWNER_REQUIRED','V2_LEDGER_NOT_RESERVED','V2_LEDGER_STATE_UNAVAILABLE','V2_GET_UNAVAILABLE','V2_GET_NON_SUCCESS','V2_GET_BODY_INVALID','V2_GET_JSON_INVALID','V2_CONSUME_OUTCOME_UNKNOWN','V2_TOKEN_CONSUMED_TEST_ONLY']);
function safe(reason,extra={}){
 return Object.freeze({status:'NEEDS_REVIEW',reason,environment:'DEV_TEST_ONLY',
 sourceIntakeFormId:INTAKE_FORM_ID,sourcePaymentFormId:PAYMENT_FORM_ID,
 authenticatedCoOwnerVerified:false,storageAclVerified:false,liveTokenAnswerMappingVerified:false,
 referenceWasIssuedByServerVerified:false,referenceTamperProof:false,referenceReplayProtected:false,
 localTokenConsumed:false,localWriteConfirmed:false,getRequests:0,externalWrites:0,newSpendKrw:0,
 legallyValidContractVerified:false,independentSettlementVerified:false,erpApproved:false,
 paymentEligible:false,passIssuable:false,deploymentAllowed:false,...extra});
}
function createV2Verifier({mode,projectId,apiKey,authenticate,allowedSubjectIds,ledger,get=strictV2Get,now=Date.now}={}){
 if(mode!=='DEV_TEST_ONLY_LOCAL'||projectId!==PROJECT||typeof apiKey!=='string'||apiKey.length<12||
  apiKey.length>4096||/[\r\n]/.test(apiKey)||typeof authenticate!=='function'||
  !Array.isArray(allowedSubjectIds)||allowedSubjectIds.length!==2||new Set(allowedSubjectIds).size!==2||
  !allowedSubjectIds.every(x=>typeof x==='string'&&/^[A-Za-z0-9._:-]{1,160}$/.test(x))||
  typeof ledger?.inspect!=='function'||typeof ledger?.consume!=='function'||typeof get!=='function'||typeof now!=='function')
  throw Error('V2_VERIFIER_NOT_CONFIGURED');
 const allowed=new Set(allowedSubjectIds);
 return Object.freeze({async verify({idToken}={}){
  if(typeof idToken!=='string'||!idToken||idToken.length>4096)return safe('V2_CO_OWNER_REQUIRED');
  let p;
  try{p=await authenticate(idToken);}catch(_){return safe('V2_CO_OWNER_REQUIRED');}
  if(p?.verified!==true||p.status!=='active'||p.role!=='co-owner'||!allowed.has(p.subjectId))
   return safe('V2_CO_OWNER_REQUIRED');
  let state;
  try{state=ledger.inspect();}catch(_){return safe('V2_LEDGER_STATE_UNAVAILABLE',{authenticatedCoOwnerVerified:true});}
  let requests=0;
  const result=(reason,extra={})=>safe(reason,{authenticatedCoOwnerVerified:true,storageAclVerified:true,getRequests:requests,...extra});
  if(state?.reserved!==true)return result('V2_LEDGER_NOT_RESERVED');
  const pages=[];
  for(const path of PATHS){
   let response;
   try{requests++;response=await get({method:'GET',hostname:'api.tally.so',path,headers:Object.freeze({
    Authorization:'Bearer '+apiKey,'tally-version':API_VERSION,Accept:'application/json'})});}
   catch(_){return result('V2_GET_UNAVAILABLE');}
   if(response?.statusCode!==200)return result('V2_GET_NON_SUCCESS');
   if(typeof response.body!=='string'||!response.body||Buffer.byteLength(response.body,'utf8')>2097152)
    return result('V2_GET_BODY_INVALID');
   try{pages.push(JSON.parse(response.body));}catch(_){return result('V2_GET_JSON_INVALID');}
  }
  const parsed=parseV2Candidate({intakePage:pages[0],catalog:pages[1],paymentPage:pages[2]});
  if(!parsed.candidate)return result(DENIALS.has(parsed.reason)?parsed.reason:'V2_PAYMENT_SOURCE_INVALID');
  const x=parsed.candidate;
  let outcome;
  try{
   // Recheck the owner immediately before the local write; no client-supplied evidence.
   const fresh=await authenticate(idToken);
   if(fresh?.verified!==true||fresh.status!=='active'||fresh.role!=='co-owner'||
    fresh.subjectId!==p.subjectId||!allowed.has(fresh.subjectId))return safe('V2_CO_OWNER_REQUIRED',{getRequests:requests});
  }catch(_){return safe('V2_CO_OWNER_REQUIRED',{getRequests:requests});}
  try{outcome=ledger.consume({tokenKey:digest('token',x.linkToken),intakeKey:digest('intake',x.intakeSubmissionId),
   schemaKey:digest('schema',[x.questionId,...x.fieldUuids]),paymentKey:digest('payment',x.submissionId),
   submittedAt:x.submittedAtMs,now:now(),clock:now});}
  catch(_){return result('V2_CONSUME_OUTCOME_UNKNOWN',{localWriteConfirmed:null});}
  if(outcome==='CONSUMED')return result('V2_TOKEN_CONSUMED_TEST_ONLY',{
   liveTokenAnswerMappingVerified:true,referenceWasIssuedByServerVerified:true,
   localTokenConsumed:true,localWriteConfirmed:true});
  if(LEDGER_DENIALS.has(outcome))return result(outcome,{
   liveTokenAnswerMappingVerified:true,
   referenceWasIssuedByServerVerified:outcome==='TOKEN_REPLAY_BLOCKED',
   referenceReplayProtected:outcome==='TOKEN_REPLAY_BLOCKED'});
  return result('V2_CONSUME_OUTCOME_UNKNOWN',{localWriteConfirmed:null});
 }});
}
// HTTP boundary: explicit fields only; never forward unknown keys, source values or raw errors.
function publicV2Verification(r){
 const reason=REASONS.has(r?.reason)?r.reason:'V2_CONSUME_OUTCOME_UNKNOWN';
 return safe(reason,{
  authenticatedCoOwnerVerified:r?.authenticatedCoOwnerVerified===true,
  storageAclVerified:r?.storageAclVerified===true,
  liveTokenAnswerMappingVerified:r?.liveTokenAnswerMappingVerified===true,
  referenceWasIssuedByServerVerified:r?.referenceWasIssuedByServerVerified===true,
  referenceReplayProtected:r?.referenceReplayProtected===true,
  localTokenConsumed:r?.localTokenConsumed===true,
  localWriteConfirmed:r?.localWriteConfirmed===null?null:r?.localWriteConfirmed===true,
  getRequests:Number.isInteger(r?.getRequests)&&r.getRequests>=0&&r.getRequests<=3?r.getRequests:0
 });
}
module.exports={createV2Verifier,publicV2Verification};
