'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {INTAKE_FORM_ID,PAYMENT_FORM_ID,ORIGINAL_DEV_FORM_IDS,
 PRODUCTION_FORM_ID,EXPECTED_FIELD_NAME,PATHS,
 inspectTestPair:inspect,inspectTestPairWithGet:run}=
 require('./dev-tally-test-only-pair-readonly');
const API_KEY='SYNTHETIC_TEST_KEY_NEVER_USE_REAL_KEY';
const PRIVATE_INTAKE='PRIVATE_INTAKE_ID_TEST';
const PRIVATE_PAYMENT='PRIVATE_PAYMENT_ID_TEST';
const FIELD_QUESTION_ID='hidden-test-intake-id-question';
const OTHER_QUESTION_ID='other-field';
const time='2026-12-02T04:20:00.000Z';
function intake(changes={}){
 return {page:1,hasMore:false,questions:[],submissions:[{
  id:PRIVATE_INTAKE,formId:INTAKE_FORM_ID,isCompleted:true,
  submittedAt:'2026-12-02T04:10:00.000Z',
  previewUrl:'PRIVATE_PREVIEW_URL',responses:[],...changes
 }]};
}
function payment(changes={},pageChanges={}){
 return {page:1,hasMore:false,questions:[{
  id:FIELD_QUESTION_ID,title:null,type:'HIDDEN_FIELDS',isDeleted:false,
  formId:PAYMENT_FORM_ID,fields:[{uuid:'synthetic-hidden-field-uuid',
   title:EXPECTED_FIELD_NAME}]
 }],submissions:[{
  id:PRIVATE_PAYMENT,formId:PAYMENT_FORM_ID,isCompleted:true,
  submittedAt:time,pdfUrl:'PRIVATE_PDF_URL',responses:[
   {id:'answer-test',formId:PAYMENT_FORM_ID,
    questionId:FIELD_QUESTION_ID,submissionId:PRIVATE_PAYMENT,
    answer:{[EXPECTED_FIELD_NAME]:PRIVATE_INTAKE}},
   {id:'answer-other',formId:PAYMENT_FORM_ID,
    questionId:OTHER_QUESTION_ID,submissionId:PRIVATE_PAYMENT,
    answer:'PRIVATE_PAYMENT_CHOICE'}
  ],...changes
 }],...pageChanges};
}
function safe(r){
 assert.equal(r.status,'NEEDS_REVIEW');
 assert.equal(r.environment,'DEV_TEST_ONLY');
 assert.equal(r.readOnly,true);assert.equal(r.writes,0);
 assert.equal(r.referenceWasIssuedByServerVerified,false);
 assert.equal(r.referenceTamperProof,false);
 assert.equal(r.referenceReplayProtected,false);
 assert.equal(r.paymentEligible,false);assert.equal(r.passIssuable,false);
 assert.equal(r.legallyValidContractVerified,false);
 assert.equal(r.independentSettlementVerified,false);
 assert.equal(r.authenticatedCoOwnerVerified,false);
 assert.equal(r.deploymentAllowed,false);
 const out=JSON.stringify(r);
 for(const secret of ['PRIVATE_',API_KEY,'Bearer',PRIVATE_INTAKE,
   PRIVATE_PAYMENT,'PDF_URL','PREVIEW_URL']){
  assert.equal(out.includes(secret),false);
 }
}
test('one original submission of each TEST form plus exact nested hidden title and answer match',()=>{
 const r=inspect(intake(),payment());safe(r);
 assert.equal(r.reason,'TEST_PAIR_TALLY_SOURCE_REFERENCE_MATCHED');
 assert.equal(r.tallySourceReferenceMatched,true);
 assert.equal(r.referenceConsistencyOnly,true);
 assert.equal(r.intakeCompletedCount,1);
 assert.equal(r.paymentCompletedCount,1);
});
test('different reference is denied even though two submissions exist',()=>{
 const p=payment();
 p.submissions[0].responses[0].answer={[EXPECTED_FIELD_NAME]:'WRONG_ID'};
 const r=inspect(intake(),p);safe(r);
 assert.equal(r.reason,'TEST_PAIR_REFERENCE_MISMATCH');
});
test('absent hidden field answer or absent metadata fails closed',()=>{
 const noResponse=payment();
 noResponse.submissions[0].responses=noResponse.submissions[0].responses.slice(1);
 for(const p of [noResponse,payment({}, {questions:[]})]){
  const r=inspect(intake(),p);safe(r);
  assert.equal(r.tallySourceReferenceMatched,false);
 }
});
test('multiple same-title field definitions cannot ambiguously pass',()=>{
 const p=payment();
 p.questions.push({id:'shadow-question',type:'HIDDEN_FIELDS',
  fields:[{title:EXPECTED_FIELD_NAME}]});
 const r=inspect(intake(),p);safe(r);
 assert.equal(r.reason,'TEST_PAIR_HIDDEN_FIELD_NOT_UNIQUE');
 assert.equal(r.exactTitleMatchCount,0);
 assert.equal(r.exactFieldTitleMatchCount,2);
});
test('duplicate response field or cross-submission response is rejected',()=>{
 const p=payment();
 p.submissions[0].responses.push({...p.submissions[0].responses[0],id:'another'});
 const q=payment();
 q.submissions[0].responses[0].submissionId='OTHER_SUBMISSION';
 for(const item of [p,q]){
  const r=inspect(intake(),item);safe(r);
  assert.equal(r.reason,'TEST_PAIR_PAYMENT_TEST_PAIR_RESPONSE_SCHEMA_INVALID');
 }
});
test('old DEV and production form IDs cannot become TEST ONLY intake/payment',()=>{
 for(const id of [...ORIGINAL_DEV_FORM_IDS,PRODUCTION_FORM_ID]){
  safe(inspect(intake({formId:id}),payment()));
  safe(inspect(intake(),payment({formId:id})));
  assert.equal(inspect(intake({formId:id}),payment()).tallySourceReferenceMatched,false);
 }
});
test('missing, incomplete, multi-row or paginated results cannot pass',()=>{
 const a=intake();a.submissions=[];
 const b=payment();b.hasMore=true;
 const c=payment();c.submissions.push({...c.submissions[0],id:'another-payment'});
 for(const [i,p] of [[a,payment()],[intake(),b],[intake(),c]]){
  const r=inspect(i,p);safe(r);
  assert.equal(r.tallySourceReferenceMatched,false);
 }
});
test('payment must be submitted after intake on Dec 2 KST',()=>{
 for(const d of ['2026-12-01T14:59:59.999Z',
   '2026-12-02T15:00:00.000Z']){
  const r=inspect(intake({submittedAt:d}),payment());safe(r);
  assert.equal(r.tallySourceReferenceMatched,false);
 }
 const r=inspect(intake({submittedAt:time}),
  payment({submittedAt:'2026-12-02T04:00:00.000Z'}));
 safe(r);assert.equal(r.reason,'TEST_PAIR_PAYMENT_PRECEDES_INTAKE');
});
test('answer must be a single named object, not scalar/array/empty/trimming',()=>{
 for(const ans of [null,{},[], '', ' PRIVATE_INTAKE_ID_TEST ',
  ['PRIVATE_INTAKE_ID_TEST']]){
  const p=payment();p.submissions[0].responses[0].answer=ans;
  const r=inspect(intake(),p);safe(r);
  assert.equal(r.tallySourceReferenceMatched,false);
 }
});
test('missing questionId or wrong response form cannot pass',()=>{
 const p=payment();p.submissions[0].responses[0].questionId=null;
 const q=payment();q.submissions[0].responses[0].formId=PRODUCTION_FORM_ID;
 for(const item of [p,q]){
  const r=inspect(intake(),item);safe(r);
  assert.equal(r.tallySourceReferenceMatched,false);
 }
});
test('exactly two fixed API GETs with no request body',async()=>{
 const calls=[];
 const r=await run({apiKey:API_KEY,get:async arg=>{
  calls.push(arg);return {statusCode:200,body:JSON.stringify(
   calls.length===1?intake():payment())};
 }});
 safe(r);
 assert.equal(r.tallySourceReferenceMatched,true);
 assert.equal(calls.length,2);
 for(let i=0;i<2;i++){
  assert.equal(calls[i].method,'GET');
  assert.equal(calls[i].hostname,'api.tally.so');
  assert.equal(calls[i].path,PATHS[i]);
  assert.equal('body' in calls[i],false);
  assert.equal(calls[i].path.includes('2026-12-01T15'),true);
  for(const forbidden of [...ORIGINAL_DEV_FORM_IDS,PRODUCTION_FORM_ID])
   assert.equal(calls[i].path.includes(forbidden),false);
 }
});
test('invalid credentials and project refuse all reads',async()=>{
 let calls=0;
 for(const opt of [{},{apiKey:'short'},
  {apiKey:API_KEY,projectId:'PROD'},
  {apiKey:API_KEY+'\n'}]){
  const r=await run({...opt,get:async()=>{calls++;return null}});
  safe(r);assert.equal(r.reason,'TEST_PAIR_GET_NOT_CONFIGURED');
 }
 assert.equal(calls,0);
});
test('network and HTTP failures are safely categorized without exposing bodies',async()=>{
 for(const response of [{statusCode:403,body:'PRIVATE_ACCESS_ERROR'},
  {statusCode:429,body:'PRIVATE_RATE_LIMIT'},
  {statusCode:200,body:'not json'},{statusCode:200,body:''},
  {statusCode:200,body:'x'.repeat(2*1024*1024+1)}]){
  const r=await run({apiKey:API_KEY,get:async()=>response});
  safe(r);assert.equal(r.tallySourceReferenceMatched,false);
 }
 const r=await run({apiKey:API_KEY,get:async()=>{
  throw Error('PRIVATE_REMOTE_TOKEN');
 }});
 safe(r);assert.equal(r.reason,'TEST_PAIR_GET_UNAVAILABLE');
});
test('one GET with invalid first source prevents second GET',async()=>{
 let calls=0;
 const r=await run({apiKey:API_KEY,get:async ()=>{
  calls++;return {statusCode:403,body:'PRIVATE_ERROR'};
 }});
 safe(r);assert.equal(calls,1);
});

test('legacy title only or name only must not substitute for nested field title',()=>{
 for(const q of [
  {id:FIELD_QUESTION_ID,type:'HIDDEN_FIELDS',title:EXPECTED_FIELD_NAME},
  {id:FIELD_QUESTION_ID,type:'HIDDEN_FIELDS',fields:[{name:EXPECTED_FIELD_NAME}]}
 ]){
  const r=inspect(intake(),payment({}, {questions:[q]}));safe(r);
  assert.equal(r.reason,'TEST_PAIR_HIDDEN_FIELD_NOT_UNIQUE');
  assert.equal(r.tallySourceReferenceMatched,false);
 }
});
test('wrong type, deleted metadata, foreign form and malformed question ID fail closed',()=>{
 for(const change of [
  {type:'INPUT_TEXT'},{isDeleted:true},{isDeleted:'false'},
  {formId:PRODUCTION_FORM_ID},{id:''},{id:123},
  {fields:[{title:EXPECTED_FIELD_NAME,isDeleted:true}]},
  {fields:[{title:EXPECTED_FIELD_NAME,formId:PRODUCTION_FORM_ID}]}
 ]){
  const p=payment();Object.assign(p.questions[0],change);
  const r=inspect(intake(),p);safe(r);
  assert.equal(r.reason,'TEST_PAIR_HIDDEN_FIELD_SCHEMA_INVALID');
  assert.equal(r.tallySourceReferenceMatched,false);
 }
});
test('duplicate nested field titles within one hidden parent fail closed',()=>{
 const p=payment();p.questions[0].fields.push({title:EXPECTED_FIELD_NAME});
 const r=inspect(intake(),p);safe(r);
 assert.equal(r.reason,'TEST_PAIR_HIDDEN_FIELD_NOT_UNIQUE');
 assert.equal(r.exactFieldTitleMatchCount,2);
});
test('multi-field parent and duplicate parent ID are not unambiguous',()=>{
 const p=payment();p.questions[0].fields.push({title:'other-hidden-field'});
 const q=payment();q.questions.push({id:FIELD_QUESTION_ID,title:'other'});
 for(const item of [p,q]){
  const r=inspect(intake(),item);safe(r);
  assert.equal(r.reason,'TEST_PAIR_HIDDEN_FIELD_AMBIGUOUS_PARENT');
  assert.equal(r.tallySourceReferenceMatched,false);
 }
});
test('other record with same name or title prevents ambiguous mapping',()=>{
 for(const other of [
  {id:'shadow',title:EXPECTED_FIELD_NAME},
  {id:'shadow',name:EXPECTED_FIELD_NAME},
  {id:'shadow',fields:[{name:EXPECTED_FIELD_NAME}]}
 ]){
  const p=payment();p.questions.push(other);
  const r=inspect(intake(),p);safe(r);
  assert.equal(r.reason,'TEST_PAIR_HIDDEN_FIELD_NOT_UNIQUE');
  assert.equal(r.tallySourceReferenceMatched,false);
 }
});
test('join to parent question ID, never field UUID or other answer',()=>{
 const p=payment();
 p.submissions[0].responses[0].questionId=p.questions[0].fields[0].uuid;
 p.submissions[0].responses[1].answer=PRIVATE_INTAKE;
 const r=inspect(intake(),p);safe(r);
 assert.equal(r.reason,'TEST_PAIR_HIDDEN_FIELD_RESPONSE_MISSING');
 assert.equal(r.tallySourceReferenceMatched,false);
});
test('successful nested mapping reports counts but does not unlock approval',()=>{
 const r=inspect(intake(),payment());safe(r);
 assert.equal(r.exactTitleMatchCount,0);
 assert.equal(r.exactFieldTitleMatchCount,1);
 assert.equal(r.exactFieldResponseCount,1);
 assert.equal(r.tallySourceReferenceMatched,true);
 assert.equal(r.erpApproved,false);
 assert.equal(r.newSpendKrw,0);
});

test('only the observed exact own field title is accepted',()=>{
 for(const answer of [
  PRIVATE_INTAKE,
  {[FIELD_QUESTION_ID]:PRIVATE_INTAKE},
  {'synthetic-hidden-field-uuid':PRIVATE_INTAKE},
  {value:PRIVATE_INTAKE},
  {testintakesubmissionid:PRIVATE_INTAKE},
  {[EXPECTED_FIELD_NAME+' ']:PRIVATE_INTAKE},
  JSON.stringify({[EXPECTED_FIELD_NAME]:PRIVATE_INTAKE}),
  Object.create({[EXPECTED_FIELD_NAME]:PRIVATE_INTAKE})
 ]){
  const p=payment();p.submissions[0].responses[0].answer=answer;
  const r=inspect(intake(),p);safe(r);
  assert.equal(r.reason,'TEST_PAIR_REFERENCE_FORMAT_INVALID');
  assert.equal(r.tallySourceReferenceMatched,false);
 }
});
test('extra object keys are rejected even if expected value is correct',()=>{
 const p=payment();
 p.submissions[0].responses[0].answer={
  [EXPECTED_FIELD_NAME]:PRIVATE_INTAKE,extra:PRIVATE_INTAKE
 };
 const r=inspect(intake(),p);safe(r);
 assert.equal(r.reason,'TEST_PAIR_REFERENCE_FORMAT_INVALID');
 assert.equal(r.tallySourceReferenceMatched,false);
});
test('named value must be an unmodified nonempty string ID',()=>{
 for(const value of [null,undefined,123,true,[],[PRIVATE_INTAKE],
  {value:PRIVATE_INTAKE},'',PRIVATE_INTAKE+'\n',' '+PRIVATE_INTAKE,
  PRIVATE_INTAKE+' ','x'.repeat(161)]){
  const p=payment();p.submissions[0].responses[0].answer={
   [EXPECTED_FIELD_NAME]:value
  };
  const r=inspect(intake(),p);safe(r);
  assert.equal(r.reason,'TEST_PAIR_REFERENCE_FORMAT_INVALID');
  assert.equal(r.tallySourceReferenceMatched,false);
 }
});
test('formattedAnswer cannot rescue missing or mismatched named answer',()=>{
 for(const answer of [undefined,{[EXPECTED_FIELD_NAME]:'WRONG_ID'}]){
  const p=payment();const x=p.submissions[0].responses[0];
  x.answer=answer;x.formattedAnswer=PRIVATE_INTAKE;
  const r=inspect(intake(),p);safe(r);
  assert.equal(r.tallySourceReferenceMatched,false);
 }
});
test('malformed submission IDs cannot be coerced or accept trailing newline',()=>{
 for(const id of [123,[PRIVATE_INTAKE],PRIVATE_INTAKE+'\n']){
  const r=inspect(intake({id}),payment());safe(r);
  assert.equal(r.reason,'TEST_PAIR_INTAKE_TEST_PAIR_SUBMISSION_INVALID');
  assert.equal(r.tallySourceReferenceMatched,false);
 }
});
test('observed named object succeeds after JSON round trip with all gates closed',()=>{
 const r=inspect(JSON.parse(JSON.stringify(intake())),
  JSON.parse(JSON.stringify(payment())));safe(r);
 assert.equal(r.tallySourceReferenceMatched,true);
 assert.equal(r.referenceConsistencyOnly,true);
 assert.equal(r.erpApproved,false);
 assert.equal(r.newSpendKrw,0);
 assert.equal(r.noRawSubmissionIdsOrAnswersReturned,true);
});
