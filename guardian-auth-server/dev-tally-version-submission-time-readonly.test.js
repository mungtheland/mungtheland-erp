'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {FORM_ID,API_PATH,analyzeDevSubmissionTimes:analyze,
 inspectDevTimesWithGet:read}=
 require('./dev-tally-version-submission-time-readonly');
const KEY='SYNTHETIC_FAKE_API_KEY_NOT_REAL';
const before='2026-11-29T05:01:59.999Z';
const within='2026-11-29T05:02:30.000Z';
const after='2026-11-29T05:03:00.000Z';
function data(){
 return {page:1,hasMore:false,
 submissions:Array.from({length:12},(_,i)=>({
  id:'SYNTHETIC_SUBMISSION_'+i,formId:FORM_ID,
  isCompleted:true,submittedAt:after,
  responseName:'PRIVATE_PERSON_NAME',
  signedUrl:'PRIVATE_SECRET_SIGNED_URL',
  responses:[{answer:'PRIVATE_CONSENT_AND_PHONE'}]
 }))};
}
function safe(r){
 assert.equal(r.status,'NEEDS_REVIEW');assert.equal(r.readOnly,true);
 assert.equal(r.writes,0);assert.equal(r.initialNewSpendBudgetKrw,0);
 assert.equal(r.sourceFormId,'OQGrdk');
 for(const prop of ['formVersionDisplayTimeZoneIndependentlyVerified',
  'versionHistoryScreenshotProviderAuthenticated',
  'versionHistoryPublishedStateVerified','historicContractTermsAtSubmissionVerified',
  'displayedTermsAtSubmissionVerified','webhookHmacVerified',
  'contractSignedVerified','erpApproved','paymentEligible',
  'passIssuable','deploymentAllowed'])assert.equal(r[prop],false);
 assert.equal(r.savedVersionIsNotProofOfLivePublication,true);
 for(const bad of [KEY,'PRIVATE_PERSON','PRIVATE_SECRET',
  'PRIVATE_CONSENT','SYNTHETIC_SUBMISSION_','accessToken'])
  assert.equal(JSON.stringify(r).includes(bad),false);
}
test('12 submissions strictly after 14:02 minute are compatible but not proof',()=>{
 const r=analyze(data());safe(r);
 assert.equal(r.reason,'DEV_VERSION_TIME_COMPARISON_ONLY');
 assert.equal(r.restSubmissionTimesChecked,true);
 assert.equal(r.afterVersionMinute,12);
 assert.equal(r.withinVersionMinute,0);
 assert.equal(r.beforeVersionMinute,0);
 assert.equal(r.submitDateBeforeContractEffectiveCount,12);
});
test('a submission before UI version minute is counted, never auto-authorized',()=>{
 const p=data();p.submissions[0].submittedAt=before;
 const r=analyze(p);safe(r);
 assert.equal(r.beforeVersionMinute,1);
 assert.equal(r.afterVersionMinute,11);
 assert.equal(r.contractSignedVerified,false);
});
test('same-minute submissions treated as ambiguous',()=>{
 const p=data();p.submissions[0].submittedAt=within;
 const r=analyze(p);safe(r);
 assert.equal(r.withinVersionMinute,1);
 assert.equal(r.afterVersionMinute,11);
});
test('at 14:02:00 and 14:02:59 are in ambiguity interval',()=>{
 for(const input of ['2026-11-29T05:02:00Z',
  '2026-11-29T05:02:59.999Z']){
  const p=data();p.submissions[0].submittedAt=input;
  const r=analyze(p);safe(r);
  assert.equal(r.withinVersionMinute,1);
 }
});
test('other form, incomplete row, duplicate id and malformed time fail closed',()=>{
 for(const change of [
  x=>{x.submissions[0].formId='PRzER1';},
  x=>{x.submissions[0].formId='F1Q94W';},
  x=>{x.submissions[0].isCompleted=false;},
  x=>{x.submissions[0].id=x.submissions[1].id;},
  x=>{x.submissions[0].submittedAt='not-date';},
  x=>{x.submissions[0].submittedAt='2026-11-29T05:03:00+09:00';}
 ]){
  const x=data();change(x);const r=analyze(x);safe(r);
  assert.equal(r.restSubmissionTimesChecked,false);
 }
});
test('non November 29 local days cannot be accepted as test submissions',()=>{
 for(const date of ['2026-11-28T14:59:59Z',
  '2026-11-29T15:00:00Z']){
  const p=data();p.submissions[0].submittedAt=date;
  const r=analyze(p);safe(r);
  assert.equal(r.reason,'DEV_VERSION_TIME_REST_DATE_OUTSIDE_TEST');
 }
});
test('pagination, less than 12 or extra row always denied',()=>{
 for(const change of [
  p=>{p.hasMore=true;},
  p=>{p.page=2;},
  p=>{p.submissions.pop();},
  p=>{p.submissions.push(p.submissions[0]);}
 ]){
  const p=data();change(p);const r=analyze(p);safe(r);
  assert.equal(r.reason,'DEV_VERSION_TIME_REST_PAGE_INVALID');
 }
});
test('malformed payload, responses, and no records do not prove a version',()=>{
 for(const p of [null,{},[],{page:1,hasMore:false,submissions:[]}]){
  const r=analyze(p);safe(r);
  assert.equal(r.restSubmissionTimesChecked,false);
 }
});
test('one GET to fixed DEV API path, no request body or private fields',async()=>{
 const req=[];
 const r=await read({apiKey:KEY,get:async x=>{
  req.push(x);return {statusCode:200,body:JSON.stringify(data())};
 }});
 safe(r);
 assert.equal(r.restSubmissionTimesChecked,true);
 assert.equal(req.length,1);
 assert.equal(req[0].path,API_PATH);
 assert.equal(req[0].method,'GET');assert.equal(req[0].hostname,'api.tally.so');
 assert.equal(req[0].headers.Authorization,'Bearer '+KEY);
 assert.equal('body'in req[0],false);
});
test('invalid credentials, project, HTTP, JSON and network fail closed safely',async()=>{
 let count=0;
 for(const input of [{apiKey:'x'},{apiKey:KEY,projectId:'PROD'},
  {apiKey:'HEADER\r\nVALUE'}]){
  const r=await read({...input,get:async()=>{count++;return null}});
  safe(r);assert.equal(r.reason,'DEV_VERSION_TIME_GET_NOT_CONFIGURED');
 }
 assert.equal(count,0);
 for(const resp of [
  {statusCode:403,body:KEY+' PRIVATE_PERSON_NAME'},
  {statusCode:404,body:'PRIVATE_PERSON_NAME'},
  {statusCode:200,body:'not json'},
  {statusCode:200,body:''}]){
  const r=await read({apiKey:KEY,get:async()=>resp});
  safe(r);assert.equal(r.restSubmissionTimesChecked,false);
 }
 const r=await read({apiKey:KEY,get:async()=>{throw Error(KEY)}});
 safe(r);assert.equal(r.reason,'DEV_VERSION_TIME_GET_UNAVAILABLE');
});
