'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createV2IssuePreflight:create,PATHS,strictV2Get}=require('./dev-test-only-v2-preflight');
const {parseV2IssueBaseline}=require('./dev-test-only-v2-source');
const {PROJECT,INTAKE_FORM_ID}=require('./dev-tally-test-only-pair-readonly');
const API='SYNTHETIC_SECRET_API_KEY',ID='SYNTHETIC_INTAKE_PRIVATE',AUTH='SYNTHETIC_AUTH_PRIVATE';
function fixture(){
 const catalog={questions:[{id:'hidden-parent',type:'HIDDEN_FIELDS',formId:'OQ5zYk',
  fields:[{uuid:'field-a',title:'testIntakeSubmissionId'},{uuid:'field-b',title:'testLinkToken'}]}]};
 return {intakePage:{page:1,hasMore:false,submissions:[{id:ID,formId:INTAKE_FORM_ID,
  isCompleted:true,submittedAt:'2026-12-02T01:00:00Z',responses:[]}]},
 catalog,paymentPage:{page:1,hasMore:false,submissions:[],total:0}};
}
function setup(f=fixture(),overrides={}){
 const calls=[];
 const config={mode:'DEV_TEST_ONLY_READ_ONLY',projectId:PROJECT,apiKey:API,
  allowedSubjectIds:['owner-a','owner-b'],
  authenticate:async t=>t===AUTH?{verified:true,role:'co-owner',status:'active',subjectId:'owner-a'}:null,
  get:async x=>{calls.push(x);return {statusCode:200,body:JSON.stringify(
   [f.intakePage,f.catalog,f.paymentPage][calls.length-1])};},...overrides};
 return {service:create(config),calls,config};
}
function safe(r){
 assert.equal(r.status,'NEEDS_REVIEW');assert.equal(r.writes,0);assert.equal(r.readOnly,true);
 for(const k of ['storageAclVerified','tokenIssued','referenceWasIssuedByServerVerified',
 'referenceTamperProof','referenceReplayProtected','legallyValidContractVerified',
 'independentSettlementVerified','erpApproved','paymentEligible','passIssuable','deploymentAllowed'])
  assert.equal(r[k],false);
 for(const v of [API,ID,AUTH,'hidden-parent','field-a','field-b','owner-a'])
  assert.equal(JSON.stringify(r).includes(v),false);
}
async function run(f,reason){const x=setup(f);const r=await x.service.inspect({idToken:AUTH});safe(r);
 assert.equal(r.reason,reason);assert.equal(r.issueBaselineVerified,false);}
test('authorized preflight executes exactly three fixed GETs and issues nothing',async()=>{
 const x=setup(),r=await x.service.inspect({idToken:AUTH});safe(r);
 assert.equal(r.reason,'V2_ISSUE_BASELINE_VERIFIED_ONLY');assert.equal(r.issueBaselineVerified,true);
 assert.equal(r.authenticatedCoOwnerVerified,true);assert.equal(r.getRequests,3);
 assert.equal(x.calls.length,3);
 for(let i=0;i<3;i++){const q=x.calls[i];assert.equal(q.path,PATHS[i]);
  assert.equal(q.method,'GET');assert.equal(q.hostname,'api.tally.so');assert.equal('body' in q,false);}
});
test('no auth, outsider and failed authentication cause zero Tally calls',async()=>{
 for(const authenticate of [async()=>null,async()=>({verified:true,role:'co-owner',status:'active',subjectId:'other'}),
  async()=>{throw Error('secret');}]){
  const x=setup(fixture(),{authenticate});const r=await x.service.inspect({idToken:AUTH});safe(r);
  assert.equal(r.authenticatedCoOwnerVerified,false);assert.equal(x.calls.length,0);
 }
 const x=setup();safe(await x.service.inspect());assert.equal(x.calls.length,0);
});
test('foreign project and invalid configuration fail before I/O',()=>{
 const {config}=setup();
 for(const v of [{projectId:'prod'},{mode:'DEV'},{apiKey:'short'},{allowedSubjectIds:['a','a']}])
  assert.throws(()=>create({...config,...v}));
});
test('wrong form, incomplete, duplicate and out-of-window intake denied',async()=>{
 for(const edit of [f=>f.intakePage.submissions[0].formId='OQGrdk',
  f=>f.intakePage.submissions[0].isCompleted=false,
  f=>f.intakePage.submissions.push(f.intakePage.submissions[0]),
  f=>f.intakePage.submissions[0].submittedAt='2026-12-03T00:00:00Z']){
  const f=fixture();edit(f);await run(f,'V2_INTAKE_SOURCE_INVALID');
 }
});
test('nonempty and paginated V2 baseline denied',async()=>{
 for(const edit of [p=>p.submissions=[{}],p=>p.hasMore=true,p=>p.total=1,p=>p.page=2]){
  const f=fixture();edit(f.paymentPage);await run(f,'V2_EMPTY_BASELINE_UNVERIFIED');
 }
});
test('wrong or duplicate hidden field denied',async()=>{
 for(const edit of [q=>q[0].type='INPUT_TEXT',q=>q[0].fields.pop(),
  q=>q[0].fields.push({uuid:'extra',title:'testLinkToken'})]){
  const f=fixture();edit(f.catalog.questions);await run(f,'V2_HIDDEN_SCHEMA_INVALID');
 }
});
test('empty-page metadata when present must agree with catalog',async()=>{
 const f=fixture();f.paymentPage.questions=JSON.parse(JSON.stringify(f.catalog.questions));
 assert.equal(parseV2IssueBaseline(f).reason,'V2_ISSUE_BASELINE_PARSED');
 f.paymentPage.questions[0].fields[0].uuid='changed';await run(f,'V2_SCHEMA_DRIFT');
});
test('HTTP, malformed body, network errors stop further reads and redact',async()=>{
 for(const [response,reason] of [[{statusCode:403,body:API},'V2_GET_NON_SUCCESS'],
  [{statusCode:200,body:API},'V2_GET_JSON_INVALID'],
  [{statusCode:200,body:''},'V2_GET_BODY_INVALID'],[null,'V2_GET_UNAVAILABLE']]){
  let n=0;const x=setup(fixture(),{get:async()=>{n++;if(!response)throw Error(API);return response;}});
  const r=await x.service.inspect({idToken:AUTH});safe(r);assert.equal(r.reason,reason);assert.equal(n,1);
 }
});
test('strict transport rejects writes, foreign host and old form before network',async()=>{
 for(const v of [{method:'POST',hostname:'api.tally.so',path:PATHS[0]},
 {method:'GET',hostname:'example.invalid',path:PATHS[0]},
 {method:'GET',hostname:'api.tally.so',path:'/forms/Vp50GJ/questions'}])
  await assert.rejects(strictV2Get(v),/V2_GET_PATH_DENIED/);
});
test('second allowlisted active owner can run the read-only preflight',async()=>{
 const x=setup(fixture(),{authenticate:async()=>({verified:true,role:'co-owner',status:'active',subjectId:'owner-b'})});
 const r=await x.service.inspect({idToken:AUTH});safe(r);assert.equal(r.issueBaselineVerified,true);
});
