'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {PROJECT,FORM_ID,PATH,CATEGORIES,
 readQuestionCatalog:parse,inspectDevQuestionsWithGet:read}=
 require('./dev-tally-questions-readonly');
const TOKEN='SYNTHETIC_BEARER_KEY_FOR_TESTS';
const catalog=()=>({hasResponses:true,questions:CATEGORIES.map(([key,fragment],i)=>({
 id:'synthetic-question-'+i,formId:FORM_ID,
 title:'SYNTHETIC '+fragment+'.',isDeleted:false,
 fields:[{uuid:'synthetic-field-'+i,
  blockGroupUuid:'synthetic-group-'+i,title:'PRIVATE_PROMPT'}]
}))});
function safe(r){
 assert.equal(r.status,'NEEDS_REVIEW');assert.equal(r.projectId,PROJECT);
 assert.equal(r.environment,'DEV');assert.equal(r.sourceFormId,FORM_ID);
 assert.equal(r.readOnly,true);assert.equal(r.writes,0);
 assert.equal(r.initialNewSpendBudgetKrw,0);
 for(const k of ['productionFormUntouched','webhookFieldsMapped',
 'historicalFormRevisionVerified','originalSignedContractArchived',
 'contractSignedVerified','paymentEligible','passIssuable','deploymentAllowed']){
  assert.equal(r[k],k==='productionFormUntouched');
 }
 const serialized=JSON.stringify(r);
 for(const text of ['PRIVATE_PROMPT',TOKEN,'Bearer','SYNTHETIC_PERSON'])
  assert.equal(serialized.includes(text),false);
}
test('all eight current question IDs are observed without contract authority',()=>{
 const r=parse(catalog());safe(r);
 assert.equal(r.reason,'DEV_CURRENT_QUESTIONS_OBSERVED_ONLY');
 assert.equal(r.questionCatalogObserved,true);
 assert.equal(r.questionIdsLinkedToCurrentForm,true);
 assert.equal(r.recognizedQuestionCount,8);
 assert.deepEqual(r.missingCategories,[]);
 assert.equal(r.currentQuestionCandidates.length,8);
 assert.equal(r.currentQuestionCandidates[0].category,'contract');
 assert.equal(r.currentQuestionCandidates[7].category,'signerName');
 assert.equal(r.currentQuestionCandidates[0].fieldUuids[0],'synthetic-field-0');
});
test('one missing category fails closed and lists only safe category names',()=>{
 const c=catalog();c.questions=c.questions.slice(1);
 const r=parse(c);safe(r);
 assert.equal(r.reason,'DEV_QUESTIONS_CATALOG_REQUIRES_REVIEW');
 assert.deepEqual(r.missingCategories,['contract']);
 assert.equal(r.recognizedQuestionCount,7);
});
test('duplicate recognized question categories are not silently arbitrated',()=>{
 const c=catalog();c.questions.push({...c.questions[0],id:'other-synthetic-question'});
 const r=parse(c);safe(r);
 assert.equal(r.reason,'DEV_QUESTIONS_CATALOG_REQUIRES_REVIEW');
 assert.equal(r.duplicateCategoryCount,1);
});
test('different or malicious form ID does not verify current Tally form',()=>{
 for(const id of ['PRzER1','OQGrdk','PRODUCTION']){
  const c=catalog();c.questions[0].formId=id;
  const r=parse(c);safe(r);
  assert.equal(r.reason,'DEV_QUESTIONS_CATALOG_REQUIRES_REVIEW');
 }
});
test('invalid and duplicated field UUIDs fail closed',()=>{
 for(const field of [
  {uuid:'../bad-path',blockGroupUuid:'group-1'},
  {uuid:'',blockGroupUuid:'group-1'},
  null
 ]){
  const c=catalog();c.questions[0].fields=[field];
  const r=parse(c);safe(r);
  assert.equal(r.reason,'DEV_QUESTIONS_CATALOG_REQUIRES_REVIEW');
 }
 const c=catalog();c.questions[0].fields=[c.questions[0].fields[0],
  c.questions[0].fields[0]];
 const r=parse(c);safe(r);
 assert.equal(r.reason,'DEV_QUESTIONS_CATALOG_REQUIRES_REVIEW');
});
test('deleted records are excluded without treating them as live',()=>{
 const c=catalog();c.questions[0].isDeleted=true;
 const r=parse(c);safe(r);
 assert.deepEqual(r.missingCategories,['contract']);
});
test('ambiguous and malformed responses fail closed',()=>{
 for(const c of [null,undefined,{},[],{questions:[]},
  {questions:'bad'}, {questions:Array(2001).fill(null)}]){
  const r=parse(c);safe(r);
  assert.equal(r.reason,'DEV_QUESTIONS_RESPONSE_INVALID');
 }
});
test('unrecognized questions cannot disclose arbitrary titles',()=>{
 const c=catalog();
 c.questions.push({id:'unknown',title:'SYNTHETIC_PERSON sensitive answer',
  formId:FORM_ID,fields:[]});
 const r=parse(c);safe(r);
 assert.equal(r.reason,'DEV_CURRENT_QUESTIONS_OBSERVED_ONLY');
 assert.equal(r.totalQuestionRecords,9);
 assert.equal(JSON.stringify(r).includes('SYNTHETIC_PERSON'),false);
});
test('an injected GET sends only fixed API path and no submission data',async()=>{
 const requests=[];
 const r=await read({apiKey:TOKEN,get:async q=>{
  requests.push(q);
  return {statusCode:200,body:JSON.stringify(catalog())};
 }});
 safe(r);
 assert.equal(r.questionCatalogObserved,true);
 assert.equal(requests.length,1);
 assert.equal(requests[0].hostname,'api.tally.so');
 assert.equal(requests[0].method,'GET');
 assert.equal(requests[0].path,PATH);
 assert.equal(PATH,'/forms/F1Q94W/questions');
 assert.equal(requests[0].headers.Authorization,'Bearer '+TOKEN);
 assert.equal('body'in requests[0],false);
});
test('no key, invalid environment or errors deny any inferred mapping',async()=>{
 let called=0;
 for(const config of [
  {},{apiKey:'too-short'},
  {apiKey:TOKEN,projectId:'production'},
  {apiKey:'KEY\r\nAuthorization: Injection'}
 ]){
  const r=await read({...config,get:async()=>{called++;return null}});
  safe(r);
  assert.equal(r.reason,'DEV_QUESTIONS_GET_NOT_CONFIGURED');
 }
 assert.equal(called,0);
 for(const response of [{statusCode:401,body:'forbidden'},
  {statusCode:500,body:TOKEN},{statusCode:200,body:'{bad'}]){
  const r=await read({apiKey:TOKEN,get:async()=>response});
  safe(r);assert.equal(r.questionCatalogObserved,false);
 }
});
test('network exception cannot leak API key and never authorizes a write',async()=>{
 const r=await read({apiKey:TOKEN,get:async()=>{throw Error(TOKEN)}});
 safe(r);assert.equal(r.reason,'DEV_QUESTIONS_GET_UNAVAILABLE');
});


test('HTTP authentication and access errors are distinguished without exposing details',async()=>{
 const table=[[400,'BAD_REQUEST'],[401,'AUTH_INVALID'],
  [403,'ACCESS_FORBIDDEN'],[404,'FORM_NOT_FOUND'],
  [429,'RATE_LIMITED'],[500,'SERVER_ERROR'],
  [503,'SERVER_ERROR'],[418,'OTHER_FAILURE']];
 for(const [statusCode,reason] of table){
  const r=await read({apiKey:TOKEN,get:async()=>({
   statusCode,
   body:'PRIVATE_BODY_DO_NOT_EXPOSE '+TOKEN,
   headers:{authorization:'Bearer '+TOKEN}
  })});
  safe(r);
  assert.equal(r.reason,'DEV_QUESTIONS_HTTP_'+reason);
  assert.equal(r.httpStatus,statusCode);
  assert.equal(r.questionCatalogObserved,false);
  assert.equal(JSON.stringify(r).includes('PRIVATE_BODY_DO_NOT_EXPOSE'),false);
 }
});

test('malformed status and absent responses never masquerade as HTTP 200',async()=>{
 for(const response of [null,{}, {statusCode:'401'},
   {statusCode:0}, {statusCode:600}, {statusCode:NaN}]){
  const r=await read({apiKey:TOKEN,get:async()=>response});
  safe(r);
  assert.equal(r.reason,'DEV_QUESTIONS_GET_INVALID_HTTP_STATUS');
  assert.equal(Object.hasOwn(r,'httpStatus'),false);
 }
});

test('HTTP 200 without body is reported separately from invalid JSON',async()=>{
 for(const body of [null,'',undefined,'x'.repeat(2*1024*1024+1)]){
  const r=await read({apiKey:TOKEN,get:async()=>({statusCode:200,body})});
  safe(r);
  assert.equal(r.reason,'DEV_QUESTIONS_GET_EMPTY_OR_OVERSIZED_RESPONSE');
 }
 const malformed=await read({apiKey:TOKEN,get:async()=>({
  statusCode:200,body:'not-json'
 })});
 safe(malformed);
 assert.equal(malformed.reason,'DEV_QUESTIONS_RESPONSE_INVALID');
});

test('success response still has no HTTP status leak or unsafe approval change',async()=>{
 const r=await read({apiKey:TOKEN,get:async()=>({
  statusCode:200,body:JSON.stringify(catalog())
 })});
 safe(r);
 assert.equal(r.reason,'DEV_CURRENT_QUESTIONS_OBSERVED_ONLY');
 assert.equal(Object.hasOwn(r,'httpStatus'),false);
 assert.equal(r.questionIdsLinkedToCurrentForm,true);
 assert.equal(r.webhookFieldsMapped,false);
});
