'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const {createV2Handler:create,validateConfig}=require('./dev-test-only-v2-server');
const {Readable}=require('node:stream');
const TOKEN='A'.repeat(43),PRIVATE='synthetic-intake',URL='https://tally.so/r/OQ5zYk?testIntakeSubmissionId='+PRIVATE+'&testLinkToken='+TOKEN;
function setup(options={}){
 let checks=0,issues=0,reads=0;
 const handler=create({html:'test page',preflight:{inspect:async()=>{checks++;return {authenticatedCoOwnerVerified:true,issueBaselineVerified:true};}},
 issuer:{issue:async()=>{issues++;return {report:{tokenIssued:true,localWriteConfirmed:true},privateLaunchUrl:URL};}},
 verifier:{verify:async()=>({reason:'V2_LEDGER_NOT_RESERVED',authenticatedCoOwnerVerified:true})},
 ledger:{inspect:()=>{reads++;return {reserved:false,consumed:false};}},...options});
 async function request(url='/api/v2/preflight',body={},changes={}){
  const content=JSON.stringify(body);const req=Readable.from([Buffer.from(content)]);
  Object.assign(req,{url,method:'POST',socket:{remoteAddress:'127.0.0.1'},headers:{
   host:'localhost:8791',origin:'http://localhost:8791','sec-fetch-site':'same-origin',
   authorization:'Bearer synthetic-auth','content-type':'application/json','content-length':String(Buffer.byteLength(content))},...changes});
  let status,headers,payload;await handler(req,{writeHead(s,h){status=s;headers=h;},end(p){payload=p;}});
  return {status,headers,body:JSON.parse(payload)};
 }
 return {request,counts:()=>[checks,issues,reads]};
}
test('locked default preflight succeeds without issuing token',async()=>{
 const s=setup(),r=await s.request();assert.equal(r.status,200);assert.equal(r.body.issueBaselineVerified,true);
 assert.equal(r.body.storageAclVerified,true);assert.equal(r.body.ledgerEmpty,true);
 assert.equal(r.body.issueEnabled,false);assert.equal(r.body.tokenIssued,false);
 assert.equal(r.body.deploymentAllowed,false);assert.deepEqual(s.counts(),[1,0,1]);
 assert.equal(r.headers['Cache-Control'],'no-store');
});
test('locked issue route never calls issuer even with confirmation',async()=>{
 const s=setup(),r=await s.request('/api/v2/issue',{confirm:'ISSUE_ONE_TEST_ONLY_TOKEN'});
 assert.equal(r.status,403);assert.equal(r.body.reason,'V2_ISSUANCE_LOCKED');assert.deepEqual(s.counts(),[0,0,0]);
});
test('only exact host, loopback and same origin can access API',async()=>{
 for(const patch of [{socket:{remoteAddress:'10.1.1.1'}},{headers:{host:'evil.invalid'}},
  {headers:{host:'localhost:8791',origin:'http://evil.invalid','sec-fetch-site':'cross-site'}}]){
  const s=setup(),r=await s.request(undefined,{},patch);assert.equal(r.status,403);assert.deepEqual(s.counts(),[0,0,0]);
 }
});
test('missing bearer, old routes and query strings blocked',async()=>{
 const s=setup();assert.equal((await s.request(undefined,{},{
  headers:{host:'localhost:8791',origin:'http://localhost:8791','sec-fetch-site':'same-origin'}})).status,401);
 for(const path of ['/dev/intake-links/issue','/api/v2/preflight?x=1','/api/payment/approve'])
  assert.equal((await s.request(path)).status,404);
 assert.deepEqual(s.counts(),[0,0,0]);
});
test('no private source or token values returned on preflight',async()=>{
 const s=setup({preflight:{inspect:async()=>({authenticatedCoOwnerVerified:true,issueBaselineVerified:true,private:PRIVATE,token:TOKEN})}});
 const r=await s.request();assert.equal(JSON.stringify(r.body).includes(PRIVATE),false);
 assert.equal(JSON.stringify(r.body).includes(TOKEN),false);
});
test('unauthorized and nonempty ledger deny preflight',async()=>{
 const a=setup({preflight:{inspect:async()=>({authenticatedCoOwnerVerified:false})}});
 assert.equal((await a.request()).status,403);assert.equal(a.counts()[2],0);
 const b=setup({ledger:{inspect:()=>({reserved:true,consumed:false})}});
 assert.equal((await b.request()).body.ledgerEmpty,false);
});
test('issue requires explicit confirmation and rejects extra client claims',async()=>{
 const s=setup({issueEnabled:true});for(const body of [{},{confirm:'no'},{confirm:'ISSUE_ONE_TEST_ONLY_TOKEN',intakeId:PRIVATE}]){
  assert.equal((await s.request('/api/v2/issue',body)).status,400);
 }assert.deepEqual(s.counts(),[0,0,0]);
});
test('enabled synthetic issuer releases only exact V2 URL with gates closed',async()=>{
 const s=setup({issueEnabled:true}),r=await s.request('/api/v2/issue',{confirm:'ISSUE_ONE_TEST_ONLY_TOKEN'});
 assert.equal(r.status,200);assert.equal(r.body.privateLaunchUrl,URL);
 assert.equal(r.body.report.tokenIssued,true);assert.equal(r.body.report.paymentEligible,false);
 assert.equal(r.body.report.passIssuable,false);assert.equal(r.body.report.deploymentAllowed,false);
 assert.equal(JSON.stringify(r.body.report).includes(TOKEN),false);
 assert.equal(r.headers['Referrer-Policy'],'no-referrer');
});
test('wrong destination or unknown commit does not release private URL',async()=>{
 for(const result of [{report:{tokenIssued:true,localWriteConfirmed:true},privateLaunchUrl:URL.replace('OQ5zYk','Vp50GJ')},
 {report:{tokenIssued:false,localWriteConfirmed:null,reason:'V2_LOCAL_COMMIT_OUTCOME_UNKNOWN'},privateLaunchUrl:URL}]){
  const s=setup({issueEnabled:true,issuer:{issue:async()=>result}}),r=await s.request('/api/v2/issue',{confirm:'ISSUE_ONE_TEST_ONLY_TOKEN'});
  assert.equal('privateLaunchUrl' in r.body,false);assert.equal(r.body.report.localWriteConfirmed,null);
 }
});
test('project override, emulator and invalid opt-in rejected at startup',()=>{
 const env={MD_DEV_TALLY_API_KEY:'synthetic-api-key',MD_PAYMENT_PARTNER_SUBJECT_IDS:'["owner-a","owner-b"]'};
 assert.equal(validateConfig(env).issueEnabled,false);
 assert.equal(validateConfig({...env,MD_TEST_ONLY_V2_ISSUE_ENABLED:'YES'}).issueEnabled,true);
 for(const extra of [{GOOGLE_CLOUD_PROJECT:'prod'},{FIREBASE_AUTH_EMULATOR_HOST:'localhost:9099'},
 {NODE_TLS_REJECT_UNAUTHORIZED:'0'},{MD_TEST_ONLY_V2_ISSUE_ENABLED:'true'}])
  assert.throws(()=>validateConfig({...env,...extra}));
});

test('verification requires exact confirmation, stays available with issuance locked and redacts private values',async()=>{
 let verifications=0;
 const s=setup({verifier:{verify:async()=>{verifications++;return {reason:'V2_TOKEN_CONSUMED_TEST_ONLY',
  authenticatedCoOwnerVerified:true,localTokenConsumed:true,localWriteConfirmed:true,
  privateLaunchUrl:URL,token:TOKEN,paymentEligible:true,deploymentAllowed:true};}}});
 assert.equal((await s.request('/api/v2/verify',{})).status,400);
 assert.equal((await s.request('/api/v2/verify',{confirm:'VERIFY_ONE_TEST_ONLY_SUBMISSION',token:TOKEN})).status,400);
 assert.equal(verifications,0);
 const r=await s.request('/api/v2/verify',{confirm:'VERIFY_ONE_TEST_ONLY_SUBMISSION'});
 assert.equal(r.status,200);assert.equal(verifications,1);assert.equal(r.body.localTokenConsumed,true);
 assert.equal(r.body.paymentEligible,false);assert.equal(r.body.deploymentAllowed,false);
 assert.equal(JSON.stringify(r.body).includes(TOKEN),false);assert.equal(JSON.stringify(r.body).includes(PRIVATE),false);
});
test('enabled issue handler refuses missing verification service',()=>{
 assert.throws(()=>setup({issueEnabled:true,verifier:null}),/V2_HANDLER_CONFIGURATION_INVALID/);
});
