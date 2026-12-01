'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {FORM_ID,KEYWORDS,analyzeDevTextShape:inspect,inspectWithGet:read}=
 require('./dev-tally-text-payload-shape-readonly');
const SECRET='SYNTHETIC_API_KEY_NOT_REAL_TOKEN';
const fakeForm=()=>({
 id:FORM_ID,updatedAt:'2026-11-29T05:02:26Z',
 blocks:Array.from({length:16},(_,i)=>({
  uuid:'FAKE_UUID_'+i,type:'TEXT',groupType:'TEXT',
  payload:{
   content:{nodes:[{type:'paragraph',children:[
    {type:'text',text:'PRIVATE_NAME_AND_CONTRACT_'+i}
   ]}]},
   editorState:{document:{children:[
    {type:'text',value:'PRIVATE_HTML_TOKEN_'+i}
   ]}},
   privateCustomKey:'PRIVATE_USER_CONTENT_DO_NOT_ECHO'
  },
  privateCustomProperty:'PRIVATE_PERSON_ID_NEVER_ECHO'
 }))
});
function safe(result){
 assert.equal(result.environment,'DEV');
 assert.equal(result.sourceFormId,'OQGrdk');
 assert.equal(result.status,'NEEDS_REVIEW');
 assert.equal(result.readOnly,true);assert.equal(result.writes,0);
 assert.equal(result.initialNewSpendBudgetKrw,0);
 for(const field of ['currentFormContentVerified','publishedRevisionVerified',
   'submissionTimeTermsVerified','webhookHmacVerified',
   'originalSignedContractArchived','contractSignedVerified',
   'paymentEligible','passIssuable','deploymentAllowed'])
  assert.equal(result[field],false);
 const json=JSON.stringify(result);
 for(const forbidden of [
  SECRET,'PRIVATE_NAME','PRIVATE_USER_CONTENT','PRIVATE_PERSON_ID',
  'PRIVATE_HTML_TOKEN','PRIVATE_','Authorization','Bearer',
  'accessToken','signedUrl','FAKE_UUID_'
 ])assert.equal(json.includes(forbidden),false);
}
test('16 real-shaped TEXT blocks report nested keys, not contract text',()=>{
 const r=inspect(fakeForm());safe(r);
 assert.equal(r.currentTextBlockStructureObserved,true);
 assert.equal(r.textBlockCount,16);
 assert.equal(r.payloadFieldPresence.content,16);
 assert.equal(r.payloadFieldPresence.editorState,16);
 assert.equal(r.payloadRootKinds.object,16);
 assert.equal(r.directFieldPresence.payload,16);
 assert.equal(r.unknownDirectFieldInstances,16);
 assert.equal(r.unknownPayloadFieldInstances,16);
 assert.equal(r.htmlStringAnyDepthBlocks,0);
 assert.equal(r.knownNestedPathKinds['payload.content.nodes#array'],16);
 assert.equal(r.knownNestedPathKinds['payload.content.nodes.item.children#array'],16);
 assert.equal(r.noRawFormValuesReturned,true);
});
test('known payload html nested path counted but actual string never returned',()=>{
 const data=fakeForm();
 data.blocks[0].payload.data={html:'PRIVATE-CONTRACT-BODY HTML'};
 const r=inspect(data);safe(r);
 assert.equal(r.htmlStringAnyDepthBlocks,1);
 assert.equal(r.knownNestedPathKinds['payload.data.html#string'],1);
 assert.equal(JSON.stringify(r).includes('PRIVATE-CONTRACT-BODY'),false);
});
test('real-like empty payload with extra content at block root never falsely verifies',()=>{
 const data=fakeForm();
 for(const b of data.blocks){b.payload={};b.content={text:'PRIVATE_ROOT_TEXT'};}
 const r=inspect(data);safe(r);
 assert.equal(r.currentTextBlockStructureObserved,true);
 assert.equal(r.textBlockCount,16);
 assert.equal(r.directFieldPresence.content,16);
 assert.equal(r.payloadRootKinds.object,16);
 assert.equal(r.htmlStringAnyDepthBlocks,0);
 assert.equal(r.publishedRevisionVerified,false);
});
test('wrong form or responses cannot be inspected as DEV',()=>{
 for(const id of ['PRzER1','VpJWxM','F1Q94W','malformed']){
  const data=fakeForm();data.id=id;
  const r=inspect(data);safe(r);
  assert.equal(r.currentTextBlockStructureObserved,false);
  assert.equal(r.reason,'DEV_TEXT_SHAPE_NOT_CURRENT_DEV');
 }
});
test('bad shape, no TEXT and too many blocks fail closed',()=>{
 for(const data of [
  null,{},[],{id:FORM_ID,blocks:[]},
  {id:FORM_ID,blocks:'bogus'},
  {id:FORM_ID,blocks:[{uuid:'q',type:'QUESTION',payload:{}}]},
  {id:FORM_ID,blocks:Array(2501).fill(fakeForm().blocks[0])}
 ]){
  const r=inspect(data);safe(r);
  assert.equal(r.currentTextBlockStructureObserved,false);
 }
});
test('GET is fixed to current DEV and has no body',async()=>{
 let count=0;
 const r=await read({apiKey:SECRET,get:async request=>{
  count++;
  assert.equal(request.method,'GET');
  assert.equal(request.hostname,'api.tally.so');
  assert.equal(request.path,'/forms/OQGrdk');
  assert.equal(request.headers.Authorization,'Bearer '+SECRET);
  assert.equal('body' in request,false);
  return {statusCode:200,body:JSON.stringify(fakeForm())};
 }});
 safe(r);
 assert.equal(count,1);
 assert.equal(r.textBlockCount,16);
});
test('bad key and project never call provider',async()=>{
 let calls=0;
 for(const options of [{apiKey:'short'},{apiKey:SECRET,projectId:'PRODUCTION'},
  {apiKey:'INJECT\r\nHEADER'}]){
  const r=await read({...options,get:async()=>{calls++;return null;}});
  safe(r);assert.equal(r.reason,'DEV_TEXT_SHAPE_GET_NOT_CONFIGURED');
 }
 assert.equal(calls,0);
});
test('HTTP, JSON and network errors return only safe statuses',async()=>{
 for(const outcome of [
  {statusCode:401,body:SECRET+' PRIVATE_USER_CONTENT_DO_NOT_ECHO'},
  {statusCode:404,body:'PRIVATE_ROOT_TEXT'},
  {statusCode:200,body:'notjson'},
  {statusCode:200,body:''}
 ]){
  const r=await read({apiKey:SECRET,get:async()=>outcome});safe(r);
  assert.equal(r.currentTextBlockStructureObserved,false);
 }
 const r=await read({apiKey:SECRET,get:async()=>{throw Error(SECRET)}});
 safe(r);assert.equal(r.reason,'DEV_TEXT_SHAPE_GET_UNAVAILABLE');
});
test('only known vocabulary keys are listed, never arbitrary property names',()=>{
 const r=inspect(fakeForm());safe(r);
 assert.equal(KEYWORDS.includes('privateCustomKey'),false);
 assert.equal(Object.keys(r.payloadFieldPresence).includes('privateCustomKey'),false);
 assert.equal(r.unknownPayloadFieldInstances,16);
});
test('recursive circular synthetic input terminates and refuses API JSON catch',()=>{
 const f=fakeForm();f.blocks[0].payload.content.self=f.blocks[0].payload.content;
 const r=inspect(f);safe(r);
 assert.equal(r.currentTextBlockStructureObserved,true);
});


test('Tally safeHTMLSchema appears as recognized payload key, never as values',()=>{
 const form=fakeForm();
 for(let i=0;i<16;i++){
  form.blocks[i].payload={
   safeHTMLSchema:[['PRIVATE_CONTRACT_CONTENT_'+i,[['tag','span']]]]
  };
 }
 const r=inspect(form);safe(r);
 assert.equal(r.textBlockCount,16);
 assert.equal(r.payloadFieldPresence.safeHTMLSchema,16);
 assert.equal(r.payloadRootKinds.object,16);
 assert.equal(r.unknownPayloadFieldInstances,0);
 assert.equal(r.knownNestedPathKinds['payload.safeHTMLSchema#array'],16);
 assert.equal(r.knownNestedPathKinds['payload.safeHTMLSchema.item#array'],16);
 assert.equal(r.htmlStringAnyDepthBlocks,0);
 assert.equal(JSON.stringify(r).includes('PRIVATE_CONTRACT_CONTENT'),false);
});
test('safeHTMLSchema missing is not assumed present on other text blocks',()=>{
 const form=fakeForm();
 form.blocks[0].payload={safeHTMLSchema:[['PRIVATE_CONTRACT_CONTENT_0']]};
 const r=inspect(form);safe(r);
 assert.equal(r.payloadFieldPresence.safeHTMLSchema,1);
 assert.equal(r.unknownPayloadFieldInstances,15);
 assert.equal(r.currentFormContentVerified,false);
});
