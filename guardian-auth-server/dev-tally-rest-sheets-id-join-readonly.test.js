'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {FORM_ID,readClipboardIds,compareRestAndClipboard:compare,
 compareWithApi:read}=require('./dev-tally-rest-sheets-id-join-readonly');
const KEY='THIS_IS_A_SYNTHETIC_TEST_TOKEN_NOT_REAL';
const sid=i=>'TALLY_SUBMISSION_ID_'+i;
const clip=()=>Array.from({length:12},(_,i)=>sid(i)).join('\r\n')+'\r\n';
function rest(){
 return {page:1,hasMore:false,submissions:Array.from({length:12},(_,i)=>({
  id:sid(i),formId:FORM_ID,isCompleted:true,
  submittedAt:'2026-11-29T07:40:00Z',
  responderName:'PRIVATE_NAME_'+i,previewUrl:'PRIVATE_SIGNED_URL'
 }))};
}
function safe(r){
 assert.equal(r.status,'NEEDS_REVIEW');
 assert.equal(r.environment,'DEV');assert.equal(r.sourceFormId,'OQGrdk');
 assert.equal(r.readOnly,true);assert.equal(r.writes,0);
 assert.equal(r.initialNewSpendBudgetKrw,0);
 for(const k of ['sheetSourceAuthenticated','webhookHmacVerified',
 'originalSignedContractArchived','submissionTimeTermsVerified',
 'contractSignedVerified','erpApproved','paymentEligible','passIssuable',
 'deploymentAllowed'])assert.equal(r[k],false);
 const raw=JSON.stringify(r);
 for(const bad of [KEY,'PRIVATE_NAME','PRIVATE_SIGNED_URL',
 'TALLY_SUBMISSION_ID_','Bearer','accessToken'])
  assert.equal(raw.includes(bad),false);
}
test('12 equal DEV Tally REST and clipboard IDs match without approving anything',()=>{
 const r=compare(rest(),clip());safe(r);
 assert.equal(r.reason,'DEV_SHEET_REST_ID_SETS_MATCH_UNAUTHENTICATED_SHEET_COPY');
 assert.equal(r.submittedIdSetsEqual,true);
 assert.equal(r.apiSubmissionIdsValidated,true);
 assert.equal(r.matchedIdCount,12);
 assert.equal(r.missingFromTallyCount,0);
 assert.equal(r.missingFromClipboardCount,0);
 assert.equal(r.sheetSourceAuthenticated,false);
});
test('order-independent exact set of 12 IDs',()=>{
 const c=clip().trim().split('\r\n').reverse().join('\n')+'\n';
 const r=compare(rest(),c);safe(r);
 assert.equal(r.submittedIdSetsEqual,true);
});
test('missing one ID changes matched count without leaking its value',()=>{
 const c=clip().trim().split('\r\n');
 c[3]='TALLY_SUBMISSION_ID_NOT_IN_REST';
 const r=compare(rest(),c.join('\r\n'));safe(r);
 assert.equal(r.reason,'DEV_SHEET_REST_ID_SET_MISMATCH');
 assert.equal(r.matchedIdCount,11);
 assert.equal(r.missingFromTallyCount,1);
 assert.equal(r.missingFromClipboardCount,1);
 assert.equal(r.submittedIdSetsEqual,false);
});
test('clipboard malformed counts, row/column copy mistakes rejected early',()=>{
 for(const c of [null,{},'',clip()+'\nEXTRA',
  'Submission ID\n'+clip(),clip().trim().split('\r\n').slice(0,11).join('\n'),
  clip().replace('TALLY_SUBMISSION_ID_2','TALLY_SUBMISSION_ID_1'),
  clip().replace('TALLY_SUBMISSION_ID_2','TALLY_SUBMISSION_ID_2\tPRIVATE_NAME'),
  'https://storage.tally.so/a\n'.repeat(12),
  'a'.repeat(10000)]){
  const r=compare(rest(),c);safe(r);
  assert.equal(r.reason,'DEV_CLIPBOARD_EXPECTED_12_IDS_INVALID');
  assert.equal(r.submittedIdSetsEqual,false);
 }
});
test('wrong form ID, incomplete response, repeated ID, date out of window block',()=>{
 const changes=[
  x=>{x.submissions[0].formId='PRzER1'},
  x=>{x.submissions[0].formId='F1Q94W'},
  x=>{x.submissions[0].isCompleted=false},
  x=>{x.submissions[0].id=x.submissions[1].id},
  x=>{x.submissions[0].submittedAt='2026-12-07T00:00:00Z'},
  x=>{x.submissions[0].submittedAt='BAD_DATE'}
 ];
 for(const change of changes){
  const x=rest();change(x);
  const r=compare(x,clip());safe(r);
  assert.equal(r.submittedIdSetsEqual,false);
 }
});
test('no page, unexpected pagination and extra submissions fail closed',()=>{
 for(const x of [null,[],{}, {page:1,hasMore:true,submissions:rest().submissions},
  {page:2,hasMore:false,submissions:rest().submissions},
  {page:1,hasMore:false,submissions:rest().submissions.slice(0,11)}]){
  const r=compare(x,clip());safe(r);
  assert.equal(r.reason,'DEV_REST_PAGE_OR_COUNT_INVALID');
 }
});
test('read uses one fixed GET only with no body and checks credentials',async()=>{
 let requests=[];
 const r=await read({apiKey:KEY,clipboardText:clip(),get:async x=>{
  requests.push(x);return {statusCode:200,body:JSON.stringify(rest())};
 }});
 safe(r);assert.equal(r.submittedIdSetsEqual,true);
 assert.equal(requests.length,1);
 assert.equal(requests[0].hostname,'api.tally.so');
 assert.equal(requests[0].method,'GET');
 assert.equal(requests[0].path.includes('/forms/OQGrdk/submissions'),true);
 assert.equal(Object.hasOwn(requests[0],'body'),false);
});
test('invalid clipboard prevents even one Tally request',async()=>{
 let count=0;
 const r=await read({apiKey:KEY,clipboardText:'oops',get:async()=>{
  count++;throw Error('MUST_NOT_CALL');
 }});
 safe(r);assert.equal(count,0);
 assert.equal(r.reason,'DEV_CLIPBOARD_EXPECTED_12_IDS_INVALID');
});
test('invalid project or short key denies any request',async()=>{
 let count=0;
 for(const p of [{apiKey:'x',clipboardText:clip()},
  {apiKey:KEY,clipboardText:clip(),projectId:'production'},
  {apiKey:'HEADER\r\nINJECTION',clipboardText:clip()}]){
  const r=await read({...p,get:async()=>{count++;return null;}});
  safe(r);assert.equal(r.reason,'DEV_SHEET_REST_GET_NOT_CONFIGURED');
 }
 assert.equal(count,0);
});
test('HTTP, body, network faults never reveal personal or session data',async()=>{
 for(const response of [
  {statusCode:401,body:'PRIVATE_NAME '+KEY},
  {statusCode:404,body:'PRIVATE_NAME'},
  {statusCode:200,body:'not-json'},
  {statusCode:200,body:''}
 ]){
  const r=await read({apiKey:KEY,clipboardText:clip(),
   get:async()=>response});
  safe(r);
  assert.equal(r.submittedIdSetsEqual,false);
 }
 const r=await read({apiKey:KEY,clipboardText:clip(),
  get:async()=>{throw Error('PRIVATE_NAME '+KEY)}});
 safe(r);assert.equal(r.reason,'DEV_SHEET_REST_GET_UNAVAILABLE');
});
