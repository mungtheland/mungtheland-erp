'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {PAYMENT_FORM_ID,NAMES,parseV2Candidate,inspectV2Candidate:inspect}=require('./dev-test-only-v2-source');
const {INTAKE_FORM_ID}=require('./dev-tally-test-only-pair-readonly');
const INTAKE='SYNTHETIC_PRIVATE_INTAKE',PAYMENT='SYNTHETIC_PRIVATE_PAYMENT',TOKEN='A'.repeat(43);
const [A,B]=NAMES;
function questions(){return [{id:'synthetic-parent',type:'HIDDEN_FIELDS',isDeleted:false,
 formId:PAYMENT_FORM_ID,fields:[{uuid:'field-a',title:A},{uuid:'field-b',title:B}]}];}
function fixture(){
 return {catalog:{questions:questions()},
  intakePage:{page:1,hasMore:false,submissions:[{id:INTAKE,formId:INTAKE_FORM_ID,
   isCompleted:true,submittedAt:'2026-12-02T01:00:00Z',responses:[]}]},
  paymentPage:{page:1,hasMore:false,questions:questions(),submissions:[{
   id:PAYMENT,formId:PAYMENT_FORM_ID,isCompleted:true,submittedAt:'2026-12-02T02:00:00Z',
   responses:[{questionId:'synthetic-parent',submissionId:PAYMENT,formId:PAYMENT_FORM_ID,
   answer:{[A]:INTAKE,[B]:TOKEN}}]}]}};
}
function safe(r){
 assert.equal(r.status,'NEEDS_REVIEW');assert.equal(r.writes,0);
 for(const k of ['liveTokenAnswerMappingVerified','referenceWasIssuedByServerVerified',
 'referenceTamperProof','referenceReplayProtected','authenticatedCoOwnerVerified',
 'legallyValidContractVerified','independentSettlementVerified','erpApproved',
 'paymentEligible','passIssuable','deploymentAllowed'])assert.equal(r[k],false);
 for(const s of [INTAKE,PAYMENT,TOKEN,'synthetic-parent','field-a','field-b'])
  assert.equal(JSON.stringify(r).includes(s),false);
}
function block(f,reason){const r=inspect(f);safe(r);assert.equal(r.reason,reason);assert.equal(r.candidateShapeMatched,false);}
const answer=f=>f.paymentPage.submissions[0].responses[0];
test('two exact named fields yield a private candidate but no verified token or approvals',()=>{
 const f=fixture(),r=inspect(f);safe(r);assert.equal(r.candidateShapeMatched,true);
 assert.equal(r.tallySourceReferenceMatched,true);
 assert.equal(parseV2Candidate(f).candidate.linkToken,TOKEN);
 assert.equal(parseV2Candidate(f).candidate.formId,PAYMENT_FORM_ID);
});
test('empty or extra payment rows and pagination are denied',()=>{
 for(const edit of [f=>f.paymentPage.submissions=[],f=>f.paymentPage.hasMore=true,
 f=>f.paymentPage.submissions.push(f.paymentPage.submissions[0]),f=>f.paymentPage.total=2]){
  const f=fixture();edit(f);block(f,'V2_PAYMENT_SOURCE_INVALID');
 }
});
test('V1 or original payment form never qualifies',()=>{
 for(const id of ['Vp50GJ','VpJWxM','PRzER1']){
  const f=fixture();f.paymentPage.submissions[0].formId=id;block(f,'V2_PAYMENT_SOURCE_INVALID');
 }
});
test('foreign or incomplete intake cannot qualify',()=>{
 for(const change of [{formId:'OQGrdk'},{isCompleted:false}]){
  const f=fixture();Object.assign(f.intakePage.submissions[0],change);block(f,'V2_INTAKE_SOURCE_INVALID');
 }
});
test('wrong order or absent timestamp zone is denied',()=>{
 const f=fixture();f.paymentPage.submissions[0].submittedAt='2026-12-01T02:00:00Z';block(f,'V2_PAYMENT_PRECEDES_INTAKE');
 const g=fixture();g.paymentPage.submissions[0].submittedAt='2026-12-02T02:00:00';block(g,'V2_PAYMENT_SOURCE_INVALID');
});
test('unexpected field, duplicate field, wrong type and split parents denied',()=>{
 for(const edit of [q=>q[0].fields.push({uuid:'extra',title:'extra'}),
 q=>q[0].fields.push({uuid:'extra',title:A}),q=>q[0].type='INPUT_TEXT',
 q=>q.push({...q[0],id:'other',fields:[q[0].fields.pop()]})]){
  const f=fixture();edit(f.catalog.questions);block(f,'V2_HIDDEN_SCHEMA_INVALID');
 }
});
test('deleted or foreign metadata and duplicate UUID denied',()=>{
 for(const edit of [q=>q[0].isDeleted=true,q=>q[0].fields[0].isDeleted=true,
 q=>q[0].fields[0].formId='Vp50GJ',q=>q[0].fields[1].uuid='field-a',
 q=>q.push({id:'other',title:A})]){
  const f=fixture();edit(f.paymentPage.questions);block(f,'V2_HIDDEN_SCHEMA_INVALID');
 }
});
test('current and observed parent and field UUIDs must agree',()=>{
 for(const edit of [q=>q[0].id='changed',q=>q[0].fields[0].uuid='changed']){
  const f=fixture();edit(f.paymentPage.questions);block(f,'V2_SCHEMA_DRIFT');
 }
});
test('wrong or duplicate response parent and cross-submission response denied',()=>{
 const f=fixture();answer(f).questionId='field-a';block(f,'V2_HIDDEN_RESPONSE_MISSING');
 const g=fixture();g.paymentPage.submissions[0].responses.push({...answer(g)});block(g,'V2_PAYMENT_SOURCE_INVALID');
 const h=fixture();answer(h).submissionId='other';block(h,'V2_PAYMENT_SOURCE_INVALID');
});
test('scalar, array, UUID keys, missing and extra keys denied',()=>{
 for(const value of [null,TOKEN,[INTAKE,TOKEN],{'field-a':INTAKE,'field-b':TOKEN},
 {[A]:INTAKE},{[A]:INTAKE,[B]:TOKEN,extra:1},Object.create({[A]:INTAKE,[B]:TOKEN})]){
  const f=fixture();answer(f).answer=value;block(f,'V2_ANSWER_SHAPE_INVALID');
 }
});
test('token and intake values must be exact valid strings',()=>{
 for(const value of [null,123,[],TOKEN+' ',TOKEN+'\n','short',TOKEN.slice(0,42)+'!']){
  const f=fixture();answer(f).answer[B]=value;block(f,'V2_ANSWER_SHAPE_INVALID');
 }
 const f=fixture();answer(f).answer[A]=123;block(f,'V2_ANSWER_SHAPE_INVALID');
});
test('different valid intake ID and formattedAnswer fallback denied',()=>{
 const f=fixture();answer(f).answer[A]='other-intake';block(f,'V2_INTAKE_REFERENCE_MISMATCH');
 const g=fixture();answer(g).formattedAnswer=answer(g).answer;delete answer(g).answer;block(g,'V2_ANSWER_SHAPE_INVALID');
});
test('named field ordering does not affect exact mapping',()=>{
 const f=fixture();f.catalog.questions[0].fields.reverse();
 answer(f).answer={[B]:TOKEN,[A]:INTAKE};
 const r=inspect(f);safe(r);assert.equal(r.candidateShapeMatched,true);
});
