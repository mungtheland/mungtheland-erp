'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {FORM_ID,PINS,KEYS,assessDevCurrentQuestionPins:assess}=
 require('./dev-tally-current-question-pins');
function catalog(){
 return {
  status:'NEEDS_REVIEW',reason:'DEV_CURRENT_QUESTIONS_OBSERVED_ONLY',
  environment:'DEV',sourceFormId:FORM_ID,readOnly:true,writes:0,
  questionCatalogObserved:true,questionIdsLinkedToCurrentForm:true,
  webhookFieldsMapped:false,missingCategories:[],
  duplicateCategoryCount:0,invalidQuestionCount:0,
  currentQuestionCandidates:KEYS.map(key=>({
   category:key,questionId:PINS[key].questionId,
   fieldUuids:[PINS[key].fieldUuid]
  }))
 };
}
function stillBlocked(r){
 assert.equal(r.status,'NEEDS_REVIEW');
 assert.equal(r.sourceFormId,'OQGrdk');
 assert.equal(r.readOnly,true);
 assert.equal(r.writes,0);
 assert.equal(r.initialNewSpendBudgetKrw,0);
 for(const name of ['webhookFieldsMapped','webhookSignatureVerified',
  'historicalFormRevisionVerified','signatureOriginalBytesVerified',
  'displayedTermsAtSubmissionVerified','contractSignedVerified',
  'paymentEligible','passIssuable','deploymentAllowed'])
  assert.equal(r[name],false);
}
test('all 8 actual DEV Tally question ids and UUIDs are pinned, read-only only',()=>{
 const r=assess(catalog());stillBlocked(r);
 assert.equal(r.currentQuestionPinsMatch,true);
 assert.equal(r.formSchemaDriftPresent,false);
 assert.equal(r.recognizedPinnedCount,8);
 assert.equal(r.reason,'DEV_CURRENT_QUESTION_PINS_MATCH_READONLY');
});
test('current pin catalog is not allowed to claim historical webhook validation',()=>{
 for(const k of ['webhookFieldsMapped','questionCatalogObserved',
  'questionIdsLinkedToCurrentForm']){
  const c=catalog();c[k]=k==='webhookFieldsMapped'?true:false;
  const r=assess(c);stillBlocked(r);
  assert.equal(r.currentQuestionPinsMatch,false);
 }
});
test('wrong form, including operating Tally and stale webhook fixture, fails',()=>{
 for(const id of ['PRzER1','F1Q94W','VpJWxM','OQGrdk2']){
  const c=catalog();c.sourceFormId=id;
  const r=assess(c);stillBlocked(r);
  assert.equal(r.reason,'DEV_CURRENT_QUESTION_CATALOG_NOT_AUTHENTICATED');
 }
});
test('each question id or UUID drift fails and exposes only the category',()=>{
 for(const key of KEYS){
  for(const part of ['questionId','fieldUuids']){
   const c=catalog();const item=c.currentQuestionCandidates.find(x=>x.category===key);
   if(part==='questionId')item.questionId='changed';
   else item.fieldUuids=['different-uuid'];
   const r=assess(c);stillBlocked(r);
   assert.equal(r.reason,'DEV_CURRENT_QUESTION_PIN_MISMATCH');
   assert.equal(r.driftCategory,key);
   assert.equal(r.currentQuestionPinsMatch,false);
  }
 }
});
test('missing, extra or duplicate questions fail with no unsafe mapping',()=>{
 const c=catalog();c.currentQuestionCandidates.pop();
 let r=assess(c);stillBlocked(r);assert.equal(r.currentQuestionPinsMatch,false);
 const extra=catalog();
 extra.currentQuestionCandidates.push({...extra.currentQuestionCandidates[0]});
 r=assess(extra);stillBlocked(r);assert.equal(r.currentQuestionPinsMatch,false);
 const duplicate=catalog();
 duplicate.currentQuestionCandidates[1].category='contract';
 r=assess(duplicate);stillBlocked(r);
 assert.equal(r.reason,'DEV_CURRENT_QUESTION_PIN_DUPLICATE_OR_UNKNOWN');
});
test('error response or a synthetic fabricated success status does not prove schema',()=>{
 for(const c of [null,{},[],
  {...catalog(),status:'VERIFIED'},
  {...catalog(),reason:'DEV_QUESTIONS_HTTP_FORM_NOT_FOUND'},
  {...catalog(),missingCategories:['signature']},
  {...catalog(),duplicateCategoryCount:1},
  {...catalog(),invalidQuestionCount:1},
  {...catalog(),writes:1}]){
  const r=assess(c);stillBlocked(r);
  assert.equal(r.reason,'DEV_CURRENT_QUESTION_CATALOG_NOT_AUTHENTICATED');
 }
});
test('same question IDs with reordered catalog still pass while keys stay unique',()=>{
 const c=catalog();
 c.currentQuestionCandidates.reverse();
 const r=assess(c);stillBlocked(r);
 assert.equal(r.currentQuestionPinsMatch,true);
});
test('immutable pinned values have no respondent data or signature URL',()=>{
 assert.equal(Object.isFrozen(PINS),true);
 assert.equal(Object.isFrozen(PINS.contract),true);
 assert.equal(KEYS.length,8);
 const out=JSON.stringify(PINS);
 for(const forbidden of ['accessToken','storage.tally.so','Submission ID',
  '전화번호','protected','signatureBase64'])
  assert.equal(out.includes(forbidden),false);
});
