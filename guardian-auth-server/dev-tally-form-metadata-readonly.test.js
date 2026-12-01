'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {PROJECT,FORM_ID,API_PATH,API_VERSION,
 inspectDevTallyFormMetadata:inspect,
 inspectDevFormWithReadOnlyGet:read}=require('./dev-tally-form-metadata-readonly');
const KEY='SYNTHETIC_API_KEY_DO_NOT_USE';
function example(){
 const blocks=[];
 for(let i=0;i<5;i++){
  const id='SYN-CHECKBOX-'+i;
  blocks.push({uuid:id,type:'CHECKBOX',groupUuid:id,
   groupType:'CHECKBOXES',payload:{isRequired:true,
   text:'PRIVATE_CONSENT_TEXT_NOT_FOR_OUTPUT'}});
 }
 blocks.push({uuid:'SYN-SIGNATURE',type:'SIGNATURE',
  groupUuid:'SYN-SIGNATURE',groupType:'SIGNATURE',
  payload:{isRequired:true,label:'PRIVATE_SIGNATURE_PROMPT'}});
 blocks.push({uuid:'SYN-NAME',type:'INPUT_TEXT',
  groupUuid:'SYN-NAME',payload:{isRequired:true}});
 blocks.push({uuid:'SYN-QUESTION',type:'QUESTION',
  groupUuid:'SYN-QUESTION',payload:{isRequired:true}});
 return {id:FORM_ID,blocks};
}
function safe(r){
 assert.equal(r.status,'NEEDS_REVIEW');
 assert.equal(r.readOnly,true);assert.equal(r.writes,0);
 assert.equal(r.initialNewSpendBudgetKrw,0);
 assert.equal(r.environment,'DEV');
 assert.equal(r.sourceFormId,FORM_ID);
 assert.equal(r.productionFormUntouched,true);
 for(const k of ['actualWebhookFieldKeysVerified',
  'historicalSubmissionFormRevisionVerified',
  'displayedContractTermsAtSubmissionVerified',
  'signatureOriginalBytesVerified','contractSignedVerified',
  'erpApproved','paymentEligible','passIssuable',
  'deploymentAllowed'])assert.equal(r[k],false);
 const result=JSON.stringify(r);
 for(const s of [KEY,'Bearer','PRIVATE_CONSENT',
  'PRIVATE_SIGNATURE_PROMPT','accessToken','signedUrl'])
  assert.equal(result.includes(s),false);
}
test('form GET only extracts candidate groups and never claims actual webhook field keys',()=>{
 const r=inspect(example());safe(r);
 assert.equal(r.reason,'DEV_FORM_BLOCKS_OBSERVED_KEYS_NOT_PROVIDER_SUBMISSION_PROOF');
 assert.equal(r.formGetAuthenticated,true);assert.equal(r.currentFormSchemaObserved,true);
 assert.equal(r.totalBlocks,8);assert.equal(r.checkboxGroupCandidates.length,5);
 assert.equal(r.signatureGroupCandidates.length,1);
 assert.equal(r.requiredSignatureBlocks,1);
 assert.equal(r.questionGroupCount,1);assert.equal(r.inputTextGroupCount,1);
 assert.equal(r.candidateIdsAreNotWebhookFieldKeys,true);
 assert.equal(r.signatureGroupCandidates[0].groupUuid,'SYN-SIGNATURE');
 assert.ok(r.checkboxGroupCandidates.every(x=>x.required===true));
});
test('an unrecognized production or unrelated form ID is blocked',()=>{
 for(const bad of ['PRzER1','VpJWxM','F1Q94W']){
  const r=inspect({...example(),id:bad});safe(r);
  assert.equal(r.reason,'DEV_FORM_ID_OR_BLOCKS_UNVERIFIED');
 }
});
test('a nested form API response can be recognized without leaking metadata text',()=>{
 const r=inspect({data:{formId:FORM_ID,blocks:example().blocks}});safe(r);
 assert.equal(r.currentFormSchemaObserved,true);
});
test('duplicate block IDs or invalid blocks are rejected',()=>{
 const a=example();a.blocks.push({...a.blocks[0]});
 const r=inspect(a);safe(r);
 assert.equal(r.reason,'DEV_FORM_BLOCK_ID_OR_SIGNATURE_UNVERIFIED');
 assert.equal(r.invalidBlocks,1);
 const b=example();b.blocks[0]={uuid:'../invalid',type:'CHECKBOX'};
 const x=inspect(b);safe(x);
 assert.equal(x.invalidBlocks,1);
});
test('missing signature block does not mean a valid current signable form',()=>{
 const a=example();a.blocks=a.blocks.filter(x=>x.type!=='SIGNATURE');
 const r=inspect(a);safe(r);
 assert.equal(r.reason,'DEV_FORM_BLOCK_ID_OR_SIGNATURE_UNVERIFIED');
 assert.equal(r.signatureBlocks,0);
});
test('malformed API metadata is always a read-only fail-closed result',()=>{
 for(const v of [null,[],{},'bad',{id:FORM_ID,blocks:[]},
  {id:FORM_ID,blocks:'not-array'},
  {id:FORM_ID,blocks:Array(2501).fill({})}]){
  const r=inspect(v);safe(r);
  assert.ok(['DEV_FORM_API_RESPONSE_INVALID',
   'DEV_FORM_ID_OR_BLOCKS_UNVERIFIED'].includes(r.reason));
 }
});
test('invalid/missing API key and reader refuse network invocation',async()=>{
 let called=0;
 for(const args of [
  {},{get:async()=>{called++;return null}},
  {get:async()=>{called++;return null},apiKey:'tiny'},
  {get:async()=>{called++;return null},apiKey:'HEADER\r\nX: INJECT'},
  {get:async()=>{called++;return null},apiKey:KEY,projectId:'production'}
 ]){
  const r=await read(args);safe(r);
  assert.equal(r.reason,'DEV_FORM_API_KEY_OR_READER_NOT_CONFIGURED');
 }
 assert.equal(called,0);
});
test('authenticated read port receives only a single fixed GET against DEV form',async()=>{
 const calls=[];
 const r=await read({apiKey:KEY,get:async request=>{
  calls.push(request);
  return {statusCode:200,body:JSON.stringify(example())};
 }});
 safe(r);
 assert.equal(r.currentFormSchemaObserved,true);
 assert.equal(calls.length,1);
 assert.equal(calls[0].hostname,'api.tally.so');
 assert.equal(calls[0].method,'GET');
 assert.equal(calls[0].path,API_PATH);
 assert.equal(API_PATH,'/forms/OQGrdk');
 assert.equal(API_VERSION,'2025-02-01');
 assert.equal(calls[0].headers.Authorization,'Bearer '+KEY);
 assert.equal(calls[0].headers['tally-version'],API_VERSION);
 assert.equal(Object.keys(calls[0]).some(k=>/body|data|post/i.test(k)),false);
});
test('invalid JSON or HTTP errors never mark actual form schema as observed',async()=>{
 for(const resp of [
  {statusCode:401,body:'INVALID KEY'},
  {statusCode:403,body:'FORBIDDEN'},
  {statusCode:302,body:'REDIRECT'},
  {statusCode:200,body:'{invalid'},
  {statusCode:200,body:'x'.repeat(2*1024*1024+1)}
 ]){
  const r=await read({apiKey:KEY,get:async()=>resp});safe(r);
  assert.equal(r.currentFormSchemaObserved,false);
  assert.ok(['DEV_FORM_API_NON_SUCCESS','DEV_FORM_API_RESPONSE_INVALID'].includes(r.reason));
 }
});
test('API errors do not expose credentials or returned response bodies',async()=>{
 const r=await read({apiKey:KEY,get:async()=>{throw Error(KEY+' PRIVATE_SUBMISSION');}});
 safe(r);assert.equal(r.reason,'DEV_FORM_API_READ_UNAVAILABLE');
 const s=await read({apiKey:KEY,get:async()=>({
  statusCode:500,body:KEY+' PRIVATE_SUBMISSION'
 })});
 safe(s);assert.equal(s.reason,'DEV_FORM_API_NON_SUCCESS');
});
test('an authenticated GET is still not a past-submission signature or approved terms proof',async()=>{
 const r=await read({apiKey:KEY,get:async()=>({
  statusCode:200,body:JSON.stringify(example())
 })});
 safe(r);
 assert.equal(r.formGetAuthenticated,true);
 assert.equal(r.historicalSubmissionFormRevisionVerified,false);
 assert.equal(r.signatureOriginalBytesVerified,false);
 assert.equal(r.contractSignedVerified,false);
});
