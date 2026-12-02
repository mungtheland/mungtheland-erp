'use strict';
// TEST ONLY CLONE: read-only, metadata-only submission count.
const PROJECT='mungtheland-guardian-test';
const FORM_ID='2jNe8j';
const ORIGINAL_DEV_FORM_ID='OQGrdk';
const PRODUCTION_FORM_ID='PRzER1';
const EXPECTED_LOCAL_DAY='2026-12-02';
const START_UTC='2026-12-01T15:00:00.000Z';
const END_UTC_EXCLUSIVE='2026-12-02T15:00:00.000Z';
const API_VERSION='2025-02-01';
const API_PATH='/forms/'+FORM_ID+'/submissions?page=1&limit=20&filter=completed'+
 '&startDate='+encodeURIComponent('2026-12-01T15:00:00Z')+
 '&endDate='+encodeURIComponent('2026-12-02T14:59:59Z');
const safe=(reason,extra={})=>Object.freeze({
 status:'NEEDS_REVIEW',reason,environment:'DEV_TEST_ONLY',
 sourceFormId:FORM_ID,projectId:PROJECT,
 readOnly:true,writes:0,newSpendKrw:0,productionFormUntouched:true,
 originalDevFormUntouched:true,originalDevSubmissionCountUnaffected:true,
 legalBindingNotAssessed:true,signaturePresentVerified:false,
 legalConsentRemovedIndependentlyVerified:false,
 marketingOptOutIndependentlyVerified:false,
 contractSignedVerified:false,erpApproved:false,paymentEligible:false,
 passIssuable:false,tokenIssuable:false,deploymentAllowed:false,
 noResponseValuesOrIdentifiersOutput:true,...extra
});
function inspectTestCloneSubmissions(page){
 if(!page||typeof page!=='object'||Array.isArray(page)||
    page.page!==1||typeof page.hasMore!=='boolean'||
    !Array.isArray(page.submissions)||page.submissions.length>20)
  return safe('TEST_CLONE_SUBMISSIONS_SCHEMA_INVALID');
 const ids=new Set();
 let invalid=0,seen=0;
 for(const s of page.submissions){
  if(!s||typeof s!=='object'||Array.isArray(s)||
     s.formId!==FORM_ID||s.isCompleted!==true||
     typeof s.id!=='string'||s.id.length<1||s.id.length>160||
     ids.has(s.id)||typeof s.submittedAt!=='string'){
   invalid++;continue;
  }
  const when=Date.parse(s.submittedAt);
  if(!Number.isFinite(when)||when<Date.parse(START_UTC)||
     when>=Date.parse(END_UTC_EXCLUSIVE)){
   invalid++;continue;
  }
  ids.add(s.id);seen++;
 }
 const report={
  expectedCompletedSubmissionCount:1,observedPageCount:page.submissions.length,
  acceptedUniqueInTargetDayCount:seen,invalidRecordCount:invalid,
  hasMore:page.hasMore,dayKst:EXPECTED_LOCAL_DAY,
  cloneIdIsSeparateFromDevIntake:FORM_ID!==ORIGINAL_DEV_FORM_ID,
  cloneIdIsSeparateFromProduction:FORM_ID!==PRODUCTION_FORM_ID,
  thisIsNotOriginalIntakeE2E:true
 };
 if(page.hasMore||invalid||seen!==1||page.submissions.length!==1)
  return safe('TEST_CLONE_SUBMISSION_COUNT_REVIEW_REQUIRED',report);
 return safe('TEST_CLONE_ONE_COMPLETED_SUBMISSION_OBSERVED',{
  ...report,cloneOneCompletedSubmissionApiVerified:true
 });
}
async function inspectTestCloneWithGet({get,apiKey,projectId=PROJECT}={}){
 if(projectId!==PROJECT||typeof get!=='function'||
    typeof apiKey!=='string'||apiKey.length<12||apiKey.length>4096||
    /[\r\n]/.test(apiKey))
  return safe('TEST_CLONE_API_READ_NOT_CONFIGURED');
 let response;
 try{
  response=await get({method:'GET',hostname:'api.tally.so',
   path:API_PATH,headers:Object.freeze({
    Authorization:'Bearer '+apiKey,
    'tally-version':API_VERSION,Accept:'application/json'
   })});
 }catch(_){return safe('TEST_CLONE_API_READ_UNAVAILABLE');}
 if(!response||!Number.isInteger(response.statusCode)||
    response.statusCode<100||response.statusCode>599)
  return safe('TEST_CLONE_HTTP_STATUS_INVALID');
 if(response.statusCode!==200)
  return safe('TEST_CLONE_API_HTTP_ERROR',{httpStatus:response.statusCode});
 if(typeof response.body!=='string'||!response.body||
    Buffer.byteLength(response.body,'utf8')>1024*1024)
  return safe('TEST_CLONE_API_BODY_INVALID');
 try{return inspectTestCloneSubmissions(JSON.parse(response.body));}
 catch(_){return safe('TEST_CLONE_SUBMISSIONS_SCHEMA_INVALID');}
}
module.exports={PROJECT,FORM_ID,ORIGINAL_DEV_FORM_ID,PRODUCTION_FORM_ID,
 API_PATH,API_VERSION,EXPECTED_LOCAL_DAY,
 inspectTestCloneSubmissions,inspectTestCloneWithGet};
