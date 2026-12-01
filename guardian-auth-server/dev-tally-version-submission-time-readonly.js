'use strict';
// DEV-only timing comparison: authenticated REST submission timestamps vs a
// *user-observed* Tally autosave history UI timestamp (Nov 29, 02:02 PM).
// Browser timezone is ASSUMED Asia/Seoul, not independently attested.
// No submitter details, raw IDs, answers, signature URLs or times printed.
// Never infer live publish, displayed terms or valid signed contract.
const {FORM_ID,PROJECT,API_PATH,API_VERSION,EXPECTED_TEST_ROWS}=
 require('./dev-tally-rest-submission-ids-readonly');
const VERSION_DISPLAY='2026-11-29 14:02 (assumed Asia/Seoul)';
const VERSION_FROM_UTC=Date.parse('2026-11-29T05:02:00Z');
const VERSION_AFTER_MINUTE_UTC=Date.parse('2026-11-29T05:03:00Z');
const TEST_START_UTC=Date.parse('2026-11-28T15:00:00Z');
const TEST_END_UTC=Date.parse('2026-11-29T15:00:00Z');
const SAFE_ID=/^[a-zA-Z0-9._:-]{4,160}$/;
const denied=(reason,other={})=>Object.freeze({
 status:'NEEDS_REVIEW',reason,environment:'DEV',sourceFormId:FORM_ID,
 projectId:PROJECT,readOnly:true,writes:0,initialNewSpendBudgetKrw:0,
 formVersionDisplayTime:VERSION_DISPLAY,
 formVersionDisplayTimeZoneIndependentlyVerified:false,
 versionHistoryScreenshotProviderAuthenticated:false,
 versionHistoryPublishedStateVerified:false,
 savedVersionIsNotProofOfLivePublication:true,
 restSubmissionTimesChecked:false,
 historicContractTermsAtSubmissionVerified:false,
 displayedTermsAtSubmissionVerified:false,
 webhookHmacVerified:false,contractSignedVerified:false,
 erpApproved:false,paymentEligible:false,passIssuable:false,
 deploymentAllowed:false,...other
});
function analyzeDevSubmissionTimes(payload){
 if(FORM_ID!=='OQGrdk'||!payload||typeof payload!=='object'||
    Array.isArray(payload)||payload.page!==1||payload.hasMore!==false||
    !Array.isArray(payload.submissions)||
    payload.submissions.length!==EXPECTED_TEST_ROWS)
  return denied('DEV_VERSION_TIME_REST_PAGE_INVALID');
 const seenIds=new Set();
 const buckets={beforeVersionMinute:0,withinVersionMinute:0,
  afterVersionMinute:0};
 for(const row of payload.submissions){
  if(!row||typeof row!=='object'||Array.isArray(row)||
     row.formId!==FORM_ID||row.isCompleted!==true||
     typeof row.id!=='string'||!SAFE_ID.test(row.id)||
     seenIds.has(row.id)||typeof row.submittedAt!=='string'||
     !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(row.submittedAt))
    return denied('DEV_VERSION_TIME_REST_ROW_INVALID');
  const when=Date.parse(row.submittedAt);
  if(!Number.isFinite(when)||when<TEST_START_UTC||when>=TEST_END_UTC)
    return denied('DEV_VERSION_TIME_REST_DATE_OUTSIDE_TEST');
  seenIds.add(row.id);
  if(when<VERSION_FROM_UTC)buckets.beforeVersionMinute++;
  else if(when<VERSION_AFTER_MINUTE_UTC)buckets.withinVersionMinute++;
  else buckets.afterVersionMinute++;
 }
 return denied('DEV_VERSION_TIME_COMPARISON_ONLY',{
  restSubmissionTimesChecked:true,completedDevSubmissionCount:seenIds.size,
  ...buckets,
  versionMinuteWindowLocal:'2026-11-29 14:02:00-14:02:59 KST (assumed)',
  submitDateBeforeContractEffectiveCount:seenIds.size,
  providerPublishedRevisionStillUnverified:true,
  noRawSubmissionTimesOrIdsPrinted:true
 });
}
async function inspectDevTimesWithGet({get,apiKey,projectId=PROJECT}={}){
 if(FORM_ID!=='OQGrdk'||projectId!==PROJECT||
  typeof get!=='function'||typeof apiKey!=='string'||
  apiKey.length<12||apiKey.length>4096||/[\r\n]/.test(apiKey))
  return denied('DEV_VERSION_TIME_GET_NOT_CONFIGURED');
 let response;
 try{
  response=await get({
   method:'GET',hostname:'api.tally.so',path:API_PATH,
   headers:Object.freeze({
    Authorization:'Bearer '+apiKey,
    'tally-version':API_VERSION,Accept:'application/json'
   })
  });
 }catch(_){return denied('DEV_VERSION_TIME_GET_UNAVAILABLE');}
 if(!response||!Number.isInteger(response.statusCode)||
    response.statusCode<100||response.statusCode>599)
  return denied('DEV_VERSION_TIME_HTTP_INVALID');
 if(response.statusCode!==200)
  return denied('DEV_VERSION_TIME_HTTP_ERROR',{httpStatus:response.statusCode});
 if(typeof response.body!=='string'||!response.body||
   Buffer.byteLength(response.body,'utf8')>4*1024*1024)
  return denied('DEV_VERSION_TIME_BODY_UNAVAILABLE');
 try{return analyzeDevSubmissionTimes(JSON.parse(response.body));}
 catch(_){return denied('DEV_VERSION_TIME_JSON_INVALID');}
}
module.exports={FORM_ID,PROJECT,API_PATH,API_VERSION,VERSION_DISPLAY,
 analyzeDevSubmissionTimes,inspectDevTimesWithGet};
