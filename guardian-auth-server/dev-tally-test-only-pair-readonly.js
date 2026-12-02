'use strict';
// DEV_TEST_ONLY: Tally-to-Tally submitted-reference audit. Strictly TWO GETs,
// in-memory only; no webhook, Sheets, token store, payments or pass issuance.
// This proves reference consistency, NOT origin authentication or link integrity.
const PROJECT='mungtheland-guardian-test';
const INTAKE_FORM_ID='2jNe8j';
const PAYMENT_FORM_ID='Vp50GJ';
const EXPECTED_FIELD_NAME='testIntakeSubmissionId';
const ORIGINAL_DEV_FORM_IDS=Object.freeze(['OQGrdk','VpJWxM']);
const PRODUCTION_FORM_ID='PRzER1';
const DAY_KST='2026-12-02';
const START_MS=Date.parse('2026-12-01T15:00:00.000Z');
const END_MS=Date.parse('2026-12-02T15:00:00.000Z');
const API_VERSION='2025-02-01';
const ID=/^[A-Za-z0-9_-]{1,160}$/;
const windowSuffix='?page=1&limit=20&filter=completed'+
 '&startDate='+encodeURIComponent('2026-12-01T15:00:00Z')+
 '&endDate='+encodeURIComponent('2026-12-02T14:59:59Z');
const PATHS=Object.freeze([
 '/forms/'+INTAKE_FORM_ID+'/submissions'+windowSuffix,
 '/forms/'+PAYMENT_FORM_ID+'/submissions'+windowSuffix
]);
const safe=(reason,fields={})=>Object.freeze({
 status:'NEEDS_REVIEW',reason,environment:'DEV_TEST_ONLY',
 sourceIntakeFormId:INTAKE_FORM_ID,sourcePaymentFormId:PAYMENT_FORM_ID,
 expectedFieldName:EXPECTED_FIELD_NAME,dayKst:DAY_KST,
 readOnly:true,writes:0,newSpendKrw:0,
 noRawSubmissionIdsOrAnswersReturned:true,
 tallySourceReferenceMatched:false,
 referenceWasIssuedByServerVerified:false,
 referenceTamperProof:false,referenceReplayProtected:false,
 authenticatedCoOwnerVerified:false,
 legallyValidContractVerified:false,independentSettlementVerified:false,
 erpApproved:false,paymentEligible:false,passIssuable:false,
 deploymentAllowed:false,...fields
});
function validPage(page,formId){
 if(!page||typeof page!=='object'||Array.isArray(page)||
   page.page!==1||page.hasMore!==false||
   !Array.isArray(page.questions)||page.questions.length>300||
   !Array.isArray(page.submissions)||page.submissions.length!==1)
  return {valid:false,reason:'TEST_PAIR_PAGE_OR_COUNT_INVALID'};
 const s=page.submissions[0];
 if(!s||typeof s!=='object'||Array.isArray(s)||
   s.formId!==formId||s.isCompleted!==true||
   typeof s.id!=='string'||!ID.test(s.id)||
   /[^A-Za-z0-9_-]/.test(s.id)||typeof s.submittedAt!=='string'||
   !Array.isArray(s.responses)||s.responses.length>300)
  return {valid:false,reason:'TEST_PAIR_SUBMISSION_INVALID'};
 const time=Date.parse(s.submittedAt);
 if(!Number.isFinite(time)||time<START_MS||time>=END_MS)
  return {valid:false,reason:'TEST_PAIR_SUBMITTED_AT_OUTSIDE_WINDOW'};
 const seen=new Set();
 for(const response of s.responses){
  if(!response||typeof response!=='object'||Array.isArray(response)||
    typeof response.questionId!=='string'||!response.questionId||
    seen.has(response.questionId)||
    (response.formId!==undefined&&response.formId!==formId)||
    (response.submissionId!==undefined&&response.submissionId!==s.id))
   return {valid:false,reason:'TEST_PAIR_RESPONSE_SCHEMA_INVALID'};
  seen.add(response.questionId);
 }
 return {valid:true,submission:s,time};
}
function inspectTestPair(intake, payment){
 const a=validPage(intake,INTAKE_FORM_ID);
 if(!a.valid)return safe('TEST_PAIR_INTAKE_'+a.reason);
 const b=validPage(payment,PAYMENT_FORM_ID);
 if(!b.valid)return safe('TEST_PAIR_PAYMENT_'+b.reason);
 if(b.time<a.time)return safe('TEST_PAIR_PAYMENT_PRECEDES_INTAKE');
 // Observed TEST ONLY REST schema (2026-12-02):
 // a HIDDEN_FIELDS question owns fields[].title; responses join to
 // the parent question.id, NOT the field UUID or an answer search.
 const isObject=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
 const qs=payment.questions.filter(isObject);
 const matches=[];
 for(const q of qs){
  if(!Array.isArray(q.fields))continue;
  for(const f of q.fields)
   if(isObject(f)&&f.title===EXPECTED_FIELD_NAME)matches.push({q,f});
 }
 const exactTitleMatchCount=qs.filter(q=>q.title===EXPECTED_FIELD_NAME).length;
 const exactFieldTitleMatchCount=matches.length;
 const counts={exactTitleMatchCount,exactFieldTitleMatchCount};
 if(matches.length!==1)return safe('TEST_PAIR_HIDDEN_FIELD_NOT_UNIQUE',counts);
 const {q,f}=matches[0];
 // Reject a different record claiming the same name, even if not hidden.
 if(qs.some(other=>other!==q&&
   (other.title===EXPECTED_FIELD_NAME||other.name===EXPECTED_FIELD_NAME||
    (Array.isArray(other.fields)&&other.fields.some(x=>
     isObject(x)&&x.name===EXPECTED_FIELD_NAME)))))
  return safe('TEST_PAIR_HIDDEN_FIELD_NOT_UNIQUE',counts);
 if(q.type!=='HIDDEN_FIELDS'||
   (q.isDeleted!==undefined&&q.isDeleted!==false)||
   (f.isDeleted!==undefined&&f.isDeleted!==false)||
   (q.formId!==undefined&&q.formId!==PAYMENT_FORM_ID)||
   (f.formId!==undefined&&f.formId!==PAYMENT_FORM_ID)||
   typeof q.id!=='string'||!ID.test(q.id))
  return safe('TEST_PAIR_HIDDEN_FIELD_SCHEMA_INVALID',counts);
 // A parent ID is insufficient to distinguish multiple nested fields.
 if(q.fields.length!==1||
   qs.filter(other=>other.id===q.id).length!==1)
  return safe('TEST_PAIR_HIDDEN_FIELD_AMBIGUOUS_PARENT',counts);
 const r=b.submission.responses.filter(x=>x.questionId===q.id);
 if(r.length!==1)return safe('TEST_PAIR_HIDDEN_FIELD_RESPONSE_MISSING',{
  exactFieldResponseCount:r.length
 });
 // Observed REST answer: { [fields[0].title]: submissionId }.
 // Accept exactly one own property with the already validated field title.
 // Never scan arbitrary values, decode strings, trim or use formattedAnswer.
 const answer=r[0].answer;
 const details={...counts,exactFieldResponseCount:1};
 if(!isObject(answer)||
   Object.keys(answer).length!==1||
   !Object.prototype.hasOwnProperty.call(answer,f.title))
  return safe('TEST_PAIR_REFERENCE_FORMAT_INVALID',details);
 const reference=answer[f.title];
 if(typeof reference!=='string'||!ID.test(reference)||
   /[^A-Za-z0-9_-]/.test(reference))
  return safe('TEST_PAIR_REFERENCE_FORMAT_INVALID',details);
 if(reference!==a.submission.id)
  return safe('TEST_PAIR_REFERENCE_MISMATCH',details);
 return safe('TEST_PAIR_TALLY_SOURCE_REFERENCE_MATCHED',{
  intakeCompletedCount:1,paymentCompletedCount:1,
  ...counts,exactFieldResponseCount:1,
  tallySourceReferenceMatched:true,
  referenceConsistencyOnly:true
 });
}
async function inspectTestPairWithGet({get,apiKey,projectId=PROJECT}={}){
 if(projectId!==PROJECT||typeof get!=='function'||
   typeof apiKey!=='string'||apiKey.length<12||apiKey.length>4096||
   /[\r\n]/.test(apiKey))
  return safe('TEST_PAIR_GET_NOT_CONFIGURED');
 const bodies=[];
 for(const path of PATHS){
  let r;
  try{
   r=await get({method:'GET',hostname:'api.tally.so',path,
    headers:Object.freeze({
     Authorization:'Bearer '+apiKey,
     'tally-version':API_VERSION,Accept:'application/json'
    })});
  }catch(_){return safe('TEST_PAIR_GET_UNAVAILABLE');}
  if(!r||!Number.isInteger(r.statusCode)||r.statusCode<100||r.statusCode>599)
   return safe('TEST_PAIR_HTTP_STATUS_INVALID');
  if(r.statusCode!==200)
   return safe('TEST_PAIR_HTTP_ERROR',{httpStatus:r.statusCode});
  if(typeof r.body!=='string'||!r.body||
     Buffer.byteLength(r.body,'utf8')>2*1024*1024)
   return safe('TEST_PAIR_BODY_INVALID');
  try{bodies.push(JSON.parse(r.body))}
  catch(_){return safe('TEST_PAIR_JSON_INVALID')}
 }
 return inspectTestPair(bodies[0],bodies[1]);
}
module.exports={PROJECT,INTAKE_FORM_ID,PAYMENT_FORM_ID,
 EXPECTED_FIELD_NAME,ORIGINAL_DEV_FORM_IDS,PRODUCTION_FORM_ID,
 PATHS,API_VERSION,DAY_KST,inspectTestPair,inspectTestPairWithGet};
