'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {API_PATH,FORM_ID,ORIGINAL_DEV_FORM_ID,PRODUCTION_FORM_ID,
 inspectTestCloneSubmissions:inspect,inspectTestCloneWithGet:read}=
 require('./dev-tally-test-only-clone-readonly');
const API_KEY='SYNTHETIC_TEST_API_KEY_NOT_VALID';
function sample(changes={}){
 return {id:'PRIVATE_SUBMISSION_ID',formId:FORM_ID,isCompleted:true,
  submittedAt:'2026-12-02T02:45:00.000Z',
  responses:[{questionId:'PRIVATE_QUESTION_ID',
   answer:'PRIVATE_NAME_TEST-20261202',
   formattedAnswer:'PRIVATE_SIGNED_FORM_LINK',
   submissionId:'PRIVATE_SUBMISSION_ID'}],
  signatureUrl:'https://storage.tally.so/PRIVATE_TOKEN',
  ...changes};
}
function payload(items=[sample()],change={}){
 return {page:1,hasMore:false,submissions:items,...change};
}
function safe(r){
 assert.equal(r.status,'NEEDS_REVIEW');
 assert.equal(r.environment,'DEV_TEST_ONLY');
 assert.equal(r.sourceFormId,FORM_ID);
 assert.equal(r.readOnly,true);assert.equal(r.writes,0);
 assert.equal(r.productionFormUntouched,true);
 assert.equal(r.originalDevFormUntouched,true);
 assert.equal(r.contractSignedVerified,false);
 assert.equal(r.erpApproved,false);assert.equal(r.paymentEligible,false);
 assert.equal(r.passIssuable,false);assert.equal(r.tokenIssuable,false);
 const printed=JSON.stringify(r);
 for(const secret of ['PRIVATE_',API_KEY,'Bearer','storage.tally.so',
  'TEST-20261202','accessToken'])
  assert.equal(printed.includes(secret),false);
}
test('one completed clone submission on Dec 2 KST is count-only observation',()=>{
 const r=inspect(payload());safe(r);
 assert.equal(r.reason,'TEST_CLONE_ONE_COMPLETED_SUBMISSION_OBSERVED');
 assert.equal(r.cloneOneCompletedSubmissionApiVerified,true);
 assert.equal(r.observedPageCount,1);
 assert.equal(r.acceptedUniqueInTargetDayCount,1);
 assert.equal(r.thisIsNotOriginalIntakeE2E,true);
});
test('zero or two test submissions do not satisfy exactly one',()=>{
 for(const subs of [[],[sample(),sample({id:'PRIVATE_SECOND_ID'})]]){
  const r=inspect(payload(subs));safe(r);
  assert.equal(r.reason,'TEST_CLONE_SUBMISSION_COUNT_REVIEW_REQUIRED');
  assert.notEqual(r.cloneOneCompletedSubmissionApiVerified,true);
 }
});
test('production and original DEV form IDs never count as clone submission',()=>{
 for(const formId of [ORIGINAL_DEV_FORM_ID,PRODUCTION_FORM_ID]){
  const r=inspect(payload([sample({formId})]));safe(r);
  assert.equal(r.invalidRecordCount,1);
  assert.notEqual(r.cloneOneCompletedSubmissionApiVerified,true);
 }
});
test('incomplete, malformed and duplicate IDs do not verify',()=>{
 for(const subs of [
  [sample({isCompleted:false})],[sample({id:null})],
  [sample({submittedAt:'invalid'})],
  [sample(),sample()]
 ]){
  const r=inspect(payload(subs));safe(r);
  assert.notEqual(r.cloneOneCompletedSubmissionApiVerified,true);
 }
});
test('KST day boundary strictly uses UTC +9 clock',()=>{
 for(const instant of ['2026-12-01T14:59:59.999Z',
   '2026-12-02T15:00:00.000Z']){
  const r=inspect(payload([sample({submittedAt:instant})]));safe(r);
  assert.equal(r.invalidRecordCount,1);
 }
 for(const instant of ['2026-12-01T15:00:00.000Z',
   '2026-12-02T14:59:59.999Z']){
  const r=inspect(payload([sample({submittedAt:instant})]));safe(r);
  assert.equal(r.acceptedUniqueInTargetDayCount,1);
 }
});
test('pagination, malformed body and unsafe schema fail closed',()=>{
 for(const x of [
  payload([sample()],{hasMore:true}),
  {page:1,hasMore:false,submissions:null},
  {page:2,hasMore:false,submissions:[]},
  null,[],{},payload(Array(21).fill(sample()))
 ]){
  const r=inspect(x);safe(r);
  assert.notEqual(r.cloneOneCompletedSubmissionApiVerified,true);
 }
});
test('authorized one GET is hardcoded to clone and 2026-12-02 KST',async()=>{
 const requests=[];
 const r=await read({apiKey:API_KEY,get:async x=>{
  requests.push(x);return {statusCode:200,body:JSON.stringify(payload())};
 }});
 safe(r);assert.equal(r.cloneOneCompletedSubmissionApiVerified,true);
 assert.equal(requests.length,1);
 const request=requests[0];
 assert.equal(request.method,'GET');
 assert.equal(request.hostname,'api.tally.so');
 assert.equal(request.path,API_PATH);
 assert.ok(request.path.includes('/forms/2jNe8j/submissions'));
 assert.equal(request.path.includes('PRzER1'),false);
 assert.equal(request.path.includes('OQGrdk'),false);
 assert.equal('body' in request,false);
});
test('bad API key, wrong project and unavailable GET cannot read',async()=>{
 let called=0;
 for(const config of [{apiKey:'short'},{apiKey:API_KEY,projectId:'production'},
  {apiKey:API_KEY.replace('API','API\n')}]){
  const r=await read({...config,get:async()=>{called++;return null}});
  safe(r);assert.equal(r.reason,'TEST_CLONE_API_READ_NOT_CONFIGURED');
 }
 assert.equal(called,0);
 const r=await read({apiKey:API_KEY,get:async()=>{throw Error('PRIVATE_TALLY_ERROR')}});
 safe(r);assert.equal(r.reason,'TEST_CLONE_API_READ_UNAVAILABLE');
});
test('non-success, invalid JSON, oversized body produce safe reasons only',async()=>{
 for(const response of [{statusCode:401,body:'PRIVATE_LOGIN_ERROR'},
  {statusCode:404,body:'PRIVATE_FORM_DOES_NOT_EXIST'},
  {statusCode:200,body:'not json'},
  {statusCode:200,body:'x'.repeat(1024*1024+1)},
  {statusCode:200,body:''}]){
  const r=await read({apiKey:API_KEY,get:async()=>response});
  safe(r);assert.notEqual(r.cloneOneCompletedSubmissionApiVerified,true);
 }
});
test('clone count does not imply actual consent, signature or original DEV integration',()=>{
 const r=inspect(payload());safe(r);
 assert.equal(r.signaturePresentVerified,false);
 assert.equal(r.legalConsentRemovedIndependentlyVerified,false);
 assert.equal(r.marketingOptOutIndependentlyVerified,false);
 assert.equal(r.tokenIssuable,false);
 assert.equal(r.sampleIsLegallyBinding,false);
});
