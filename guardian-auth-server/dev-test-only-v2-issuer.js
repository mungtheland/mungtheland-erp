'use strict';
// Unwired TEST ONLY issuer. No HTTP route and no Tally writes.
// A private return value is for a future authenticated local browser only.
const {PROJECT,INTAKE_FORM_ID}=require('./dev-tally-test-only-pair-readonly');
const {PAYMENT_FORM_ID}=require('./dev-test-only-v2-source');
const {createV2IssuePreflight}=require('./dev-test-only-v2-preflight');
const {createDevLinkTokenGenerator}=require('./tally-payment-intake-token-crypto');
const {TTL_MS,digest}=require('./dev-test-only-v2-ledger');
const id=x=>typeof x==='string'&&x.length>0&&x.length<=160&&!/[^A-Za-z0-9_-]/.test(x);
const safe=(reason,details={})=>Object.freeze({
 status:'NEEDS_REVIEW',reason,environment:'DEV_TEST_ONLY',sourcePaymentFormId:PAYMENT_FORM_ID,
 externalWrites:0,newSpendKrw:0,tokenIssued:false,localWriteConfirmed:false,
 authenticatedCoOwnerVerified:false,liveTokenAnswerMappingVerified:false,
 referenceWasIssuedByServerVerified:false,referenceTamperProof:false,referenceReplayProtected:false,
 legallyValidContractVerified:false,independentSettlementVerified:false,erpApproved:false,
 paymentEligible:false,passIssuable:false,deploymentAllowed:false,...details
});
function createV2Issuer({mode,projectId,apiKey,authenticate,allowedSubjectIds,ledger,now=Date.now,get}={}){
 if(mode!=='DEV_TEST_ONLY_LOCAL'||projectId!==PROJECT||typeof ledger?.reserve!=='function'||
  typeof now!=='function')throw Error('V2_ISSUER_NOT_CONFIGURED');
 const preflight=createV2IssuePreflight({mode:'DEV_TEST_ONLY_READ_ONLY',projectId,apiKey,authenticate,allowedSubjectIds,get});
 const generate=createDevLinkTokenGenerator();
 return Object.freeze({async issue({idToken}={}){
  const check=await preflight.inspectPrivate({idToken});
  if(!check.candidate||check.report?.issueBaselineVerified!==true)return {report:safe('V2_ISSUE_PREFLIGHT_DENIED')};
  const x=check.candidate;
  if(x.intakeFormId!==INTAKE_FORM_ID||x.paymentFormId!==PAYMENT_FORM_ID||!id(x.intakeSubmissionId)||
    !id(x.questionId)||!Array.isArray(x.fieldUuids)||x.fieldUuids.length!==2||
    !x.fieldUuids.every(id))return {report:safe('V2_ISSUE_SOURCE_INVALID')};
  let raw,issuedAt;
  try{raw=await generate();issuedAt=now();}
  catch(_){return {report:safe('V2_GENERATION_FAILED')};}
  if(typeof raw!=='string'||raw.length!==43||/[^A-Za-z0-9_-]/.test(raw)||
    !Number.isSafeInteger(issuedAt)||issuedAt<x.intakeSubmittedAtMs||
    !Number.isSafeInteger(issuedAt+TTL_MS))return {report:safe('V2_GENERATION_FAILED')};
  let outcome;
  try{outcome=ledger.reserve({tokenKey:digest('token',raw),intakeKey:digest('intake',x.intakeSubmissionId),
   schemaKey:digest('schema',[x.questionId,...x.fieldUuids]),issuedAt,expiresAt:issuedAt+TTL_MS});}
  catch(_){return {report:safe('V2_LOCAL_COMMIT_OUTCOME_UNKNOWN',{localWriteConfirmed:null})};}
  if(outcome==='ALREADY_RESERVED')return {report:safe('V2_ALREADY_RESERVED')};
  if(outcome!=='RESERVED')return {report:safe('V2_LOCAL_COMMIT_OUTCOME_UNKNOWN',{localWriteConfirmed:null})};
  const url=new URL('https://tally.so/r/'+PAYMENT_FORM_ID);
  url.searchParams.set('testIntakeSubmissionId',x.intakeSubmissionId);
  url.searchParams.set('testLinkToken',raw);
  return {report:safe('V2_TOKEN_RESERVED_ONLY',{tokenIssued:true,localWriteConfirmed:true,
   authenticatedCoOwnerVerified:true}),privateLaunchUrl:url.toString()};
 }});
}
module.exports={createV2Issuer};
