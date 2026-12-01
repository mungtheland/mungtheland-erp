'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {PROJECT,EXPECTED_DEV_SLUG,PREVIOUS_FORM_ID,PATH,
 inspectList,inspectAccessibleForms:read}=
 require('./dev-tally-forms-list-readonly');
const KEY='NOT_A_REAL_SECRET_TOKEN';
const list=(items=[],hasMore=false)=>({items,hasMore});
const entry=(id,name)=>({id,name,workspaceId:'PRIVATE_WORKSPACE'});
function safe(x){
 assert.equal(x.status,'NEEDS_REVIEW');
 assert.equal(x.environment,'DEV');assert.equal(x.readOnly,true);
 assert.equal(x.writes,0);assert.equal(x.initialNewSpendBudgetKrw,0);
 assert.equal(x.productionFormUntouched,true);
 for(const key of ['authorizedToUseDiscoveredId','questionIdsVerified',
  'webhookFieldsMapped','historicalFormRevisionVerified',
  'contractSignedVerified','paymentEligible','passIssuable',
  'deploymentAllowed'])assert.equal(x[key],false);
 const out=JSON.stringify(x);
 for(const secret of [KEY,'PRIVATE_WORKSPACE','PRIVATE_OTHER_FORM_NAME',
  'Authorization','Bearer'])assert.equal(out.includes(secret),false);
}
test('404 diagnosis: previous ID missing while dev-like candidate exists',()=>{
 const r=inspectList(list([entry('Abc567','멍더랜드 입소 신청 및 이용계약서'),
  entry('Xyz789','PRIVATE_OTHER_FORM_NAME')]));
 safe(r);
 assert.equal(r.reason,'DEV_ID_CANDIDATES_NEED_TALLY_UI_CONFIRMATION');
 assert.deepEqual(r.candidateFormIds,['Abc567']);
 assert.equal(r.foundPreviousFormId,false);
 assert.equal(r.foundExactDevShareSlugAsId,false);
 assert.equal(r.authorizedToUseDiscoveredId,false);
});
test('candidate title ambiguity never promotes any form automatically',()=>{
 const r=inspectList(list([
  entry('P12345','멍더랜드 입소 신청 및 이용계약서'),
  entry('D12345','멍더랜드 입소 신청 및 이용계약서')
 ]));
 safe(r);
 assert.equal(r.potentialTitleAmbiguity,true);
 assert.equal(r.matchingTitleCount,2);
 assert.equal(r.authorizedToUseDiscoveredId,false);
});
test('dev short share slug seen in list is not automatic ownership approval',()=>{
 const r=inspectList(list([
  entry(EXPECTED_DEV_SLUG,'멍더랜드 입소 신청 및 이용계약서')
 ]));
 safe(r);
 assert.equal(r.reason,'DEV_SHARE_SLUG_SEEN_IN_FORMS_LIST_REVIEW_REQUIRED');
 assert.equal(r.foundExactDevShareSlugAsId,true);
});
test('previous webhook ID present but questions returned 404 remains blocked',()=>{
 const r=inspectList(list([
  entry(PREVIOUS_FORM_ID,'멍더랜드 입소 신청 및 이용계약서')
 ]));
 safe(r);
 assert.equal(r.reason,'DEV_PREVIOUS_ID_VISIBLE_QUESTIONS_404_REQUIRES_REVIEW');
 assert.equal(r.foundPreviousFormId,true);
});
test('no listed candidate and no prior ID means account context review',()=>{
 const r=inspectList(list([entry('Other11','PRIVATE_OTHER_FORM_NAME')]));
 safe(r);
 assert.equal(r.reason,'DEV_FORM_NOT_FOUND_IN_ACCESSIBLE_LIST');
 assert.equal(r.matchingTitleCount,0);
});
test('pagination remains incomplete and never claims all forms checked',()=>{
 const r=inspectList(list([entry('Abc567','멍더랜드 입소 신청 및 이용계약서')],true));
 safe(r);
 assert.equal(r.reason,'DEV_FORM_LIST_MORE_PAGES_NOT_CHECKED');
 assert.equal(r.hasMore,true);
});
test('invalid and duplicate ID metadata are rejected without exposure',()=>{
 for(const o of [null,{},[],{items:[]}, {items:[],hasMore:3},
  list([entry('../bad','PRIVATE_OTHER_FORM_NAME')]),
  list([entry('Good12',4)]),
  list([entry('AAA111','x'),entry('AAA111','y')])]){
  const r=inspectList(o);safe(r);
  assert.ok(['DEV_FORM_LIST_RESPONSE_INVALID',
   'DEV_FORM_LIST_DUPLICATED_IDS'].includes(r.reason));
 }
});
test('GET cannot be redirected to production form or submissions',async()=>{
 let called=0,request;
 const r=await read({apiKey:KEY,get:async x=>{
  request=x;called++;
  return {statusCode:200,body:JSON.stringify(list([]))};
 }});
 safe(r);assert.equal(called,1);
 assert.equal(request.method,'GET');
 assert.equal(request.hostname,'api.tally.so');
 assert.equal(request.path,PATH);
 assert.equal(PATH,'/forms?page=1&limit=500');
 assert.equal('body' in request,false);
 assert.equal(request.headers.Authorization,'Bearer '+KEY);
});
test('missing key, non-200 response and network faults are safe',async()=>{
 const noKey=await read({get:async()=>{throw Error('SHOULD_NOT_CALL')}});
 safe(noKey);assert.equal(noKey.reason,'DEV_FORM_LIST_GET_NOT_CONFIGURED');
 const auth=await read({apiKey:KEY,get:async()=>({
  statusCode:401,body:KEY+' PRIVATE_OTHER_FORM_NAME'
 })});
 safe(auth);assert.equal(auth.reason,'DEV_FORM_LIST_GET_HTTP_ERROR');
 assert.equal(auth.httpStatus,401);
 const net=await read({apiKey:KEY,get:async()=>{throw Error(KEY)}});
 safe(net);assert.equal(net.reason,'DEV_FORM_LIST_GET_UNAVAILABLE');
});
