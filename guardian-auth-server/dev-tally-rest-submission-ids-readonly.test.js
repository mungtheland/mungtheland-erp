'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {PROJECT,FORM_ID,PINS,KEYS,EXPECTED_TEST_ROWS,API_PATH,
 inspectRestSubmissionIds:inspect,
 inspectDevRestSubmissionsWithGet:read}=
 require('./dev-tally-rest-submission-ids-readonly');
const API_KEY='SYNTHETIC_API_KEY_NOT_VALID';
function sample(i){
 const id='synthetic-submission-'+i;
 return {id,formId:FORM_ID,isCompleted:true,
  submittedAt:'2026-11-29T07:15:00.000Z',
  previewUrl:'PRIVATE_PREVIEW_URL_WITH_TOKEN',
  pdfUrl:'PRIVATE_PDF_URL_WITH_SIGNATURE',
  responses:[
   ...KEYS.map(k=>({
    id:'synthetic-response-'+k+'-'+i,
    formId:FORM_ID,submissionId:id,
    questionId:PINS[k].questionId,
    answer:'PRIVATE_ANSWER_WITH_NAME_PHONE_AND_SIGNATURE',
    formattedAnswer:'PRIVATE_FORMATTED_ANSWER',
    respondentId:'PRIVATE_RESPONDENT_ID'
   })),
   {id:'other-'+i,questionId:'unrelated-private-question',
    answer:'PRIVATE_EXTRA_ANSWER',formId:FORM_ID,submissionId:id}
  ]};
}
function page(){
 return {page:1,limit:20,hasMore:false,
  questions:[{id:'UNRELATED',title:'PRIVATE_QUESTION_TITLE'}],
  submissions:Array.from({length:EXPECTED_TEST_ROWS},(_,i)=>sample(i+1))};
}
function safe(r){
 assert.equal(r.status,'NEEDS_REVIEW');
 assert.equal(r.environment,'DEV');assert.equal(r.projectId,PROJECT);
 assert.equal(r.sourceFormId,'OQGrdk');
 assert.equal(r.readOnly,true);assert.equal(r.writes,0);
 assert.equal(r.initialNewSpendBudgetKrw,0);
 for(const key of ['webhookSignatureVerified','webhookFieldsMapped',
  'sourceRecordImmutable','historicalFormRevisionVerified',
  'signatureOriginalBytesVerified','contractSignedVerified','erpApproved',
  'paymentEligible','passIssuable','deploymentAllowed'])
  assert.equal(r[key],false);
 const s=JSON.stringify(r);
 for(const secret of ['PRIVATE_',API_KEY,'Bearer','synthetic-submission-',
  'accessToken','formattedAnswer','respondentId'])
  assert.equal(s.includes(secret),false);
}
test('12 real-shaped synthetic submissions with all pinned question IDs pass metadata only',()=>{
 const r=inspect(page());safe(r);
 assert.equal(r.reason,'DEV_REST_SUBMISSION_QUESTION_IDS_MATCH_CURRENT_ONLY');
 assert.equal(r.restSubmissionQuestionIdsMatched,true);
 assert.equal(r.questionIdPresenceChecked,true);
 assert.equal(r.observedSubmissionCount,12);
 assert.equal(r.preEffectiveSubmissionCount,12);
 for(const k of KEYS)assert.equal(r.perQuestionPresenceCount[k],12);
 assert.equal(r.contractSignedVerified,false);
});
test('one question missing fails closed without disclosing response body',()=>{
 const p=page();p.submissions[0].responses=p.submissions[0].responses.filter(
  x=>x.questionId!==PINS.signature.questionId);
 const r=inspect(p);safe(r);
 assert.equal(r.reason,'DEV_REST_SUBMISSION_QUESTION_IDS_REQUIRE_REVIEW');
 assert.equal(r.restSubmissionQuestionIdsMatched,false);
 assert.equal(r.perQuestionPresenceCount.signature,11);
});
test('duplicate question ID in one response is a conflict',()=>{
 const p=page();p.submissions[2].responses.push(
  {...p.submissions[2].responses[0],id:'other-test'});
 const r=inspect(p);safe(r);
 assert.equal(r.missingOrDuplicateQuestionSetCount,1);
 assert.equal(r.restSubmissionQuestionIdsMatched,false);
});
test('production or unrelated form IDs reject before counts can verify',()=>{
 for(const id of ['PRzER1','F1Q94W','VpJWxM']){
  const p=page();p.submissions[0].formId=id;
  const r=inspect(p);safe(r);
  assert.equal(r.invalidRecordCount,1);
  assert.equal(r.restSubmissionQuestionIdsMatched,false);
 }
});
test('altered nested response form or submission ID denies verification',()=>{
 for(const field of ['formId','submissionId']){
  const p=page();p.submissions[0].responses[0][field]='mismatched';
  const r=inspect(p);safe(r);
  assert.equal(r.invalidRecordCount,1);
  assert.equal(r.restSubmissionQuestionIdsMatched,false);
 }
});
test('outside 2026-11-29 KST test window is not proof',()=>{
 for(const date of ['2026-11-28T14:59:59.999Z',
  '2026-11-29T15:00:00.000Z','INVALID']){
  const p=page();p.submissions[0].submittedAt=date;
  const r=inspect(p);safe(r);
  assert.equal(r.invalidRecordCount,1);
 }
});
test('pagination and mismatched row count do not pass by truncation',()=>{
 for(const change of [
  p=>{p.hasMore=true},
  p=>{p.submissions.pop()},
  p=>{p.submissions.push(sample(13))}
 ]){
  const p=page();change(p);const r=inspect(p);safe(r);
  assert.equal(r.restSubmissionQuestionIdsMatched,false);
 }
});
test('duplicate submission ID rejected and exact IDs not printed',()=>{
 const p=page();p.submissions[1].id=p.submissions[0].id;
 const r=inspect(p);safe(r);
 assert.equal(r.invalidRecordCount,1);
});
test('invalid responses and incomplete submissions are not treated as valid',()=>{
 for(const change of [
  s=>{s.responses=null},
  s=>{s.isCompleted=false},
  s=>{s.id=null},
  s=>{s.responses[0]=null}
 ]){
  const p=page();change(p.submissions[0]);
  const r=inspect(p);safe(r);
  assert.equal(r.restSubmissionQuestionIdsMatched,false);
 }
});
test('malformed or excessive payloads fail closed',()=>{
 for(const p of [null,[],{}, {page:1,hasMore:false},
  {page:1,hasMore:false,submissions:[]},
  {page:1,hasMore:false,submissions:Array(21).fill(sample(1))}]){
  const r=inspect(p);safe(r);
  assert.equal(r.reason,'DEV_REST_SUBMISSIONS_SCHEMA_INVALID');
 }
});
test('one fixed GET only with KST date filter and no request body',async()=>{
 const calls=[];
 const r=await read({apiKey:API_KEY,get:async req=>{
  calls.push(req);return {statusCode:200,body:JSON.stringify(page())};
 }});
 safe(r);assert.equal(r.restSubmissionQuestionIdsMatched,true);
 assert.equal(calls.length,1);
 assert.equal(calls[0].method,'GET');
 assert.equal(calls[0].hostname,'api.tally.so');
 assert.equal(calls[0].path,API_PATH);
 assert.equal('body' in calls[0],false);
 assert.equal(API_PATH.includes('/forms/OQGrdk/submissions'),true);
 assert.equal(API_PATH.includes('2026-11-28T15'),true);
 assert.equal(API_PATH.includes('2026-11-29T14'),true);
});
test('errors and invalid API keys do not leak or mark submissions verified',async()=>{
 let count=0;
 for(const cfg of [{},{apiKey:'bad'}, {apiKey:API_KEY,projectId:'PROD'}]){
  const r=await read({...cfg,get:async()=>{count++;return null}});
  safe(r);assert.equal(r.reason,'DEV_REST_SUBMISSIONS_GET_NOT_CONFIGURED');
 }
 assert.equal(count,0);
 for(const response of [{statusCode:403,body:'PRIVATE_ANSWER'},
  {statusCode:404,body:'PRIVATE_ANSWER'},
  {statusCode:200,body:'notjson'}, {statusCode:200,body:''}]){
  const r=await read({apiKey:API_KEY,get:async()=>response});
  safe(r);assert.equal(r.restSubmissionQuestionIdsMatched,false);
 }
 const r=await read({apiKey:API_KEY,get:async()=>{
  throw Error('PRIVATE_NETWORK_MESSAGE '+API_KEY);
 }});
 safe(r);assert.equal(r.reason,'DEV_REST_SUBMISSIONS_GET_UNAVAILABLE');
});
