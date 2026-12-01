'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const probeModule=pathToFileURL(path.join(__dirname,'dev-intake-link-readonly-probe.mjs')).href;
const P='x'.repeat(43);
async function run({authStatus=200,authBody={
 authenticated:true,paymentConfirmationAuthorized:true
},inspectStatus=403,inspectBody={
 status:'NEEDS_REVIEW',reason:'LINK_TOKEN_UNVERIFIED',paymentEligible:false,writes:0
},throwNetwork=false,makeToken=()=>P}={}){
 const calls=[];
 const {runDevIntakeLinkReadOnlyProbe}=await import(probeModule);
 const result=await runDevIntakeLinkReadOnlyProbe({
  idToken:'SECRET_FIREBASE_BEARER_DO_NOT_ECHO',
  createProbeToken:makeToken,
  request:async (url,options)=>{
   calls.push({url,options});
   if(throwNetwork)throw Error('PRIVATE_USER_AND_BEARER_LEAK');
   if(url==='/api/dev/partner-payment/auth-check')
    return {status:authStatus,json:async()=>authBody};
   if(url==='/dev/intake-links/inspect')
    return {status:inspectStatus,json:async()=>inspectBody};
   throw Error('UNEXPECTED_ENDPOINT');
  }
 });
 assert.equal(result.environment,'DEV');assert.equal(result.readOnly,true);
 assert.equal(result.writes,0);assert.equal(result.paymentEligible,false);
 assert.equal(result.passIssuable,false);assert.equal(result.contractSignedVerified,false);
 assert.equal(result.tokenIssued,false);assert.equal(result.archiveCreated,false);
 assert.equal(result.productionFormUntouched,true);
 const json=JSON.stringify(result);
 for(const secret of ['SECRET_FIREBASE','PRIVATE_USER',P])
  assert.equal(json.includes(secret),false);
 assert.ok(calls.every(c=>c.url!=='/dev/intake-links/issue'));
 return {result,calls};
}
test('authenticated co-owner plus unknown-token denial is PASS, but no issue, payment or pass',async()=>{
 const {result,calls}=await run();
 assert.equal(result.status,'PASS');
 assert.equal(result.reason,'DEV_CO_OWNER_AUTH_AND_UNKNOWN_TOKEN_DENIAL_VERIFIED');
 assert.deepEqual(calls.map(c=>c.url),[
  '/api/dev/partner-payment/auth-check','/dev/intake-links/inspect']);
 assert.equal(calls[0].options.method,'GET');
 assert.equal(calls[1].options.method,'POST');
 assert.equal(calls[1].options.cache,'no-store');
 assert.equal(JSON.parse(calls[1].options.body).token,P);
 assert.equal(calls[1].options.headers.Authorization,
  'Bearer SECRET_FIREBASE_BEARER_DO_NOT_ECHO');
});
test('missing or denied owner token cannot reach token inspect',async()=>{
 for(const status of [401,403,404,503]){
  const {result,calls}=await run({authStatus:status});
  assert.equal(result.status,'NEEDS_REVIEW');
  assert.equal(result.reason,'DEV_CO_OWNER_AUTH_NOT_VERIFIED');
  assert.equal(calls.length,1);
 }
});
test('forged 200 auth without both required booleans stops before inspect',async()=>{
 for(const body of [{authenticated:false,paymentConfirmationAuthorized:true},
  {authenticated:true,paymentConfirmationAuthorized:false},{},null]){
  const {result,calls}=await run({authBody:body});
  assert.equal(result.reason,'DEV_CO_OWNER_AUTH_RESPONSE_INVALID');
  assert.equal(calls.length,1);
 }
});
test('invalid random-token generator is rejected before any inspect request',async()=>{
 for(const token of ['short','PRIVATE TOKEN','y'.repeat(44),null]){
  const {result,calls}=await run({makeToken:()=>token});
  assert.equal(result.reason,'DEV_RANDOM_PROBE_TOKEN_INVALID');
  assert.equal(calls.length,1);
 }
});
test('unexpected 200 from unknown token never becomes positive evidence',async()=>{
 const {result}=await run({inspectStatus:200,inspectBody:{
  status:'INTAKE_REFERENCE_FOUND',intakeSubmissionId:'PRIVATE_ID',
  paymentEligible:false,writes:0
 }});
 assert.equal(result.reason,'DEV_INSPECT_DENIAL_NOT_VERIFIED');
 assert.equal(result.status,'NEEDS_REVIEW');
});
test('forged response with payment grant, write or wrong reason stays BLOCKED',async()=>{
 for(const over of [{paymentEligible:true},{writes:1},
  {status:'INTAKE_REFERENCE_FOUND'},{reason:'CO_OWNER_PERMISSION_REQUIRED'},
  {reason:'LINK_TOKEN_ISSUED'}]){
  const {result}=await run({inspectBody:{
   status:'NEEDS_REVIEW',reason:'LINK_TOKEN_UNVERIFIED',
   paymentEligible:false,writes:0,...over
  }});
  assert.equal(result.reason,'DEV_INSPECT_RESPONSE_INVALID');
  assert.equal(result.status,'NEEDS_REVIEW');
 }
});
test('network and private server failure details never leak',async()=>{
 const {result}=await run({throwNetwork:true});
 assert.equal(result.reason,'DEV_READONLY_PROBE_UNAVAILABLE');
 assert.equal(result.status,'NEEDS_REVIEW');
});
test('incomplete inputs fail closed without running requests',async()=>{
 const {runDevIntakeLinkReadOnlyProbe}=await import(probeModule);
 const result=await runDevIntakeLinkReadOnlyProbe({request:async()=>{throw Error('called')}});
 assert.equal(result.reason,'DEV_PROBE_NOT_CONFIGURED');
 assert.equal(result.writes,0);
});
test('browser page only links read-only probe; no issue endpoint or token output',async()=>{
 const [html,module,server]=await Promise.all([
  'dev-payment-review.html','dev-intake-link-readonly-probe.mjs','local-server.js'
 ].map(n=>fs.readFile(path.join(__dirname,n),'utf8')));
 assert.match(html,/auth-inspect-probe/);
 assert.match(html,/runDevIntakeLinkReadOnlyProbe/);
 assert.match(server,/requestPath==='\/dev\/intake-link-readonly-probe\.mjs'/);
 assert.doesNotMatch(module,/request\(['"]\/dev\/intake-links\/issue/);
 assert.doesNotMatch(html,/fetch\(['"]\/dev\/intake-links\/issue/);
});
