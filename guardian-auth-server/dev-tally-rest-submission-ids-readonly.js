'use strict';
// Analyze Tally REST submissions IN MEMORY ONLY, never print answers, person
// identifiers, signed URLs, response IDs or raw responses. No storage or
// operational flow integration; not proof of historical contract acceptance.
const {FORM_ID,PINS,KEYS}=require('./dev-tally-current-question-pins');
const PROJECT='mungtheland-guardian-test';
const EXPECTED_LOCAL_DATE='2026-11-29';
const START_UTC='2026-11-28T15:00:00.000Z';
const END_UTC_EXCLUSIVE='2026-11-29T15:00:00.000Z';
const EXPECTED_TEST_ROWS=12;
const DATE_FROM='2026-11-28T15:00:00Z';
const DATE_TO='2026-11-29T14:59:59Z';
const API_PATH='/forms/'+FORM_ID+'/submissions?page=1&limit=20'+
 '&filter=completed&startDate='+encodeURIComponent(DATE_FROM)+
 '&endDate='+encodeURIComponent(DATE_TO);
const API_VERSION='2025-02-01';
const fail=(reason,extra={})=>Object.freeze({
 status:'NEEDS_REVIEW',reason,environment:'DEV',
 sourceFormId:FORM_ID,projectId:PROJECT,
 readOnly:true,writes:0,initialNewSpendBudgetKrw:0,
 questionIdPresenceChecked:false,
 restSubmissionQuestionIdsMatched:false,
 webhookSignatureVerified:false,webhookFieldsMapped:false,
 sourceRecordImmutable:false,historicalFormRevisionVerified:false,
 signatureOriginalBytesVerified:false,contractSignedVerified:false,
 erpApproved:false,paymentEligible:false,passIssuable:false,
 deploymentAllowed:false,...extra
});
function inspectRestSubmissionIds(payload){
 if(FORM_ID!=='OQGrdk'||!payload||typeof payload!=='object'||
  Array.isArray(payload)||payload.page!==1||
  typeof payload.hasMore!=='boolean'||
  !Array.isArray(payload.submissions)||
  payload.submissions.length<1||payload.submissions.length>20)
  return fail('DEV_REST_SUBMISSIONS_SCHEMA_INVALID');
 const totals=Object.fromEntries(KEYS.map(k=>[k,0]));
 let invalid=0,missingRequired=0,seen=0,seenPreEffective=0;
 const submissionIds=new Set();
 for(const s of payload.submissions){
  if(!s||typeof s!=='object'||Array.isArray(s)||
     s.formId!==FORM_ID||s.isCompleted!==true||
     typeof s.id!=='string'||s.id.length<1||s.id.length>160||
     submissionIds.has(s.id)||
     !Array.isArray(s.responses)||s.responses.length>300||
     typeof s.submittedAt!=='string'){
    invalid++;continue;
  }
  const t=Date.parse(s.submittedAt);
  if(!Number.isFinite(t)||t<Date.parse(START_UTC)||
     t>=Date.parse(END_UTC_EXCLUSIVE)){invalid++;continue;}
  submissionIds.add(s.id);seen++;
  if(t<Date.parse('2026-12-07T00:00:00Z'))seenPreEffective++;
  const groupCount=Object.fromEntries(KEYS.map(k=>[k,0]));
  let badField=false;
  for(const r of s.responses){
   if(!r||typeof r!=='object'||Array.isArray(r)||
      (r.formId!==undefined&&r.formId!==FORM_ID)||
      (r.submissionId!==undefined&&r.submissionId!==s.id)){
    badField=true;break;
   }
   for(const key of KEYS){
    if(r.questionId===PINS[key].questionId)groupCount[key]++;
   }
  }
  if(badField){invalid++;continue;}
  if(KEYS.some(k=>groupCount[k]!==1)){missingRequired++;continue;}
  for(const key of KEYS)totals[key]++;
 }
 const summary={
  observedSubmissionCount:payload.submissions.length,
  acceptedFormAndDateCount:seen,
  expectedTestRows:EXPECTED_TEST_ROWS,
  hasMore:payload.hasMore,
  invalidRecordCount:invalid,
  missingOrDuplicateQuestionSetCount:missingRequired,
  perQuestionPresenceCount:Object.freeze(totals),
  preEffectiveSubmissionCount:seenPreEffective,
  // No submission IDs, answers, names, URLs, signatures or body logged.
  outputContainsNoResponseValues:true
 };
 if(payload.hasMore||seen!==EXPECTED_TEST_ROWS||
   invalid||missingRequired||payload.submissions.length!==EXPECTED_TEST_ROWS)
  return fail('DEV_REST_SUBMISSION_QUESTION_IDS_REQUIRE_REVIEW',summary);
 return fail('DEV_REST_SUBMISSION_QUESTION_IDS_MATCH_CURRENT_ONLY',{
  ...summary,questionIdPresenceChecked:true,
  restSubmissionQuestionIdsMatched:true
 });
}
async function inspectDevRestSubmissionsWithGet({get,apiKey,projectId=PROJECT}={}){
 if(projectId!==PROJECT||typeof get!=='function'||
  typeof apiKey!=='string'||apiKey.length<12||apiKey.length>4096||
  /[\r\n]/.test(apiKey))
  return fail('DEV_REST_SUBMISSIONS_GET_NOT_CONFIGURED');
 let r;
 try{
  r=await get({method:'GET',hostname:'api.tally.so',
   path:API_PATH,headers:Object.freeze({
    Authorization:'Bearer '+apiKey,
    'tally-version':API_VERSION,Accept:'application/json'
   })});
 }catch(_){return fail('DEV_REST_SUBMISSIONS_GET_UNAVAILABLE');}
 if(!r||!Number.isInteger(r.statusCode)||
    r.statusCode<100||r.statusCode>599)
  return fail('DEV_REST_SUBMISSIONS_HTTP_STATUS_INVALID');
 if(r.statusCode!==200)
  return fail('DEV_REST_SUBMISSIONS_GET_HTTP_ERROR',{httpStatus:r.statusCode});
 if(typeof r.body!=='string'||!r.body||
    Buffer.byteLength(r.body,'utf8')>4*1024*1024)
  return fail('DEV_REST_SUBMISSIONS_BODY_UNAVAILABLE');
 try{return inspectRestSubmissionIds(JSON.parse(r.body));}
 catch(_){return fail('DEV_REST_SUBMISSIONS_SCHEMA_INVALID');}
}
module.exports={PROJECT,FORM_ID,KEYS,PINS,EXPECTED_LOCAL_DATE,
 EXPECTED_TEST_ROWS,API_PATH,API_VERSION,inspectRestSubmissionIds,
 inspectDevRestSubmissionsWithGet};
