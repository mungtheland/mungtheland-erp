'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createHmac}=require('node:crypto');
const {createDevTallyWebhookVerifier:make,MAX_BODY_BYTES,PROJECT}=
 require('./dev-tally-webhook-verifier');
const SECRET='synthetic-dev-only-secret-for-unit-testing';
const FORM='DEV-TALLY-FORM-STRICT-001';
const EVENT='DEV-EVENT-0001',SUB='DEV-SUB-0001';
const example=()=>({
 eventId:EVENT,eventType:'FORM_RESPONSE',createdAt:'2026-12-01T09:00:00Z',
 data:{formId:FORM,responseId:SUB,submissionId:SUB,
  createdAt:'2026-12-01T08:59:59Z',
  fields:[{key:'SYNTHETIC',type:'TEXT',value:'PRIVATE-NAME-NOT-FOR-LOG'}]}
});
const sign=obj=>createHmac('sha256',SECRET)
 .update(JSON.stringify(obj)).digest('base64');
const attempt=(obj=example(),{header,contentType='application/json',
 rawBody,headers}={})=>{
 const p=Buffer.isBuffer(rawBody)?rawBody:Buffer.from(JSON.stringify(obj));
 const signature=header===undefined?sign(obj):header;
 return make({signingSecret:SECRET,expectedFormId:FORM}).verify({
  headers:headers||{'tally-signature':signature,'content-type':contentType},
  rawBody:p
 });
};
function safe(r){
 assert.equal(r.status,'NEEDS_REVIEW');
 assert.equal(r.environment,'DEV');
 assert.equal(r.readOnly,true);assert.equal(r.writes,0);
 for(const key of ['sourceRecordImmutable','submissionTermsCaptured',
  'replayProtectionSatisfied','archiveWriteAuthorized',
  'contractSignedVerified','erpApproved','paymentEligible','passIssuable'])
  assert.equal(r[key],false);
 assert.equal(JSON.stringify(r).includes('PRIVATE-NAME-NOT-FOR-LOG'),false);
 assert.equal(JSON.stringify(r).includes(SECRET),false);
}
test('valid official HMAC over parsed JSON authenticates delivery only',()=>{
 const r=attempt();safe(r);
 assert.equal(r.reason,'DEV_WEBHOOK_SIGNATURE_CONFIRMED_ONLY');
 assert.equal(r.providerSignatureVerified,true);
 assert.equal(r.sourceRecordAuthenticated,true);
 assert.equal(r.formId,FORM);assert.equal(r.submissionId,SUB);
 assert.equal(r.eventId,EVENT);
 assert.equal(r.sourceCreatedAt,'2026-12-01T08:59:59Z');
 assert.equal('fields' in r,false);
});
test('canonical JSON reserialization follows documented Tally calculation',()=>{
 const obj=example(),body=Buffer.from(JSON.stringify(obj,null,2));
 const r=attempt(obj,{rawBody:body});safe(r);
 assert.equal(r.providerSignatureVerified,true);
});
test('invalid, absent, malformed, repeated or incorrect signatures are rejected',()=>{
 for(const signature of ['',null,'bad','0'.repeat(43)+'=',
  'a'.repeat(43)+'=', ['a','b']]){
  const r=attempt(example(),{header:signature});safe(r);
  assert.equal(r.providerSignatureVerified,false);
  assert.equal(r.reason,'DEV_WEBHOOK_SIGNATURE_INVALID');
 }
 const r=attempt(example(),{headers:{'content-type':'application/json'}});
 safe(r);assert.equal(r.reason,'DEV_WEBHOOK_SIGNATURE_INVALID');
});
test('tampered content fails cryptographic verification',()=>{
 const obj=example(), changed=example();
 changed.data.fields[0].value='TAMPERED';
 const r=attempt(obj,{rawBody:Buffer.from(JSON.stringify(changed))});safe(r);
 assert.equal(r.providerSignatureVerified,false);
 assert.equal(r.reason,'DEV_WEBHOOK_SIGNATURE_INVALID');
});
test('other DEV and operating form IDs cannot masquerade as this form',()=>{
 for(const id of ['PRzER1','OQGrdk','VpJWxM','DEV-OTHER-FORM']){
  const obj=example();obj.data.formId=id;
  const r=attempt(obj);safe(r);
  assert.equal(r.reason,'DEV_WEBHOOK_SOURCE_FORM_UNVERIFIED');
  assert.equal(r.providerSignatureVerified,false);
 }
});
test('wrong event type, source mismatch and malformed submitted times rejected',()=>{
 for(const change of [
  x=>{x.eventType='FORM_DELETED';},
  x=>{x.data.responseId='DIFFERENT';},
  x=>{x.data.submissionId='bad/id';},
  x=>{x.data.createdAt='2026-02-30T08:59:59Z';},
  x=>{x.createdAt='not-a-time';},
  x=>{x.data.fields='not-array';},
  x=>{x.data.fields=new Array(301).fill(null);}
 ]){
  const obj=example();change(obj);
  const r=attempt(obj);safe(r);
  assert.equal(r.reason,'DEV_WEBHOOK_SOURCE_FORM_UNVERIFIED');
 }
});
test('invalid, huge or non-Buffer bodies never reach signature verification',()=>{
 const verifier=make({signingSecret:SECRET,expectedFormId:FORM});
 for(const rawBody of [null,'plain',Buffer.alloc(0),Buffer.alloc(MAX_BODY_BYTES+1)]){
  const r=verifier.verify({headers:{'tally-signature':sign(example()),
   'content-type':'application/json'},rawBody});safe(r);
  assert.equal(r.reason,'DEV_WEBHOOK_BODY_INVALID');
 }
});
test('JSON parse failure and invalid UTF-8 are rejected without raw payload echo',()=>{
 for(const rawBody of [Buffer.from('{bad'),Buffer.from([0xff,0xfe,0xfd])]){
  const r=attempt(example(),{rawBody});safe(r);
  assert.equal(r.reason,'DEV_WEBHOOK_JSON_INVALID');
 }
});
test('wrong content types and missing content types blocked',()=>{
 for(const contentType of ['text/plain','application/x-www-form-urlencoded','']){
  const r=attempt(example(),{contentType});safe(r);
  assert.equal(r.reason,'DEV_WEBHOOK_CONTENT_TYPE_INVALID');
 }
 const r=attempt(example(),{headers:{'tally-signature':sign(example())}});
 safe(r);assert.equal(r.reason,'DEV_WEBHOOK_CONTENT_TYPE_INVALID');
});
test('signature for valid JSON array does not count as a form event',()=>{
 const obj=[1,2,3],r=attempt(obj);safe(r);
 assert.equal(r.reason,'DEV_WEBHOOK_JSON_INVALID');
});
test('factory fails closed on project, signing secret or form ID absence',()=>{
 for(const args of [
  {},{signingSecret:SECRET},{expectedFormId:FORM},
  {signingSecret:'short',expectedFormId:FORM},
  {signingSecret:SECRET,expectedFormId:'bad/id'},
  {signingSecret:SECRET,expectedFormId:FORM,projectId:'PRODUCTION'}
 ])assert.throws(()=>make(args),/DEV_TALLY_WEBHOOK_VERIFIER_NOT_CONFIGURED/);
 assert.equal(PROJECT,'mungtheland-guardian-test');
});
test('signed webhook replay is not falsely marked immutable or replay protected',()=>{
 const one=attempt(),two=attempt();safe(one);safe(two);
 assert.equal(one.providerSignatureVerified,true);
 assert.equal(two.providerSignatureVerified,true);
 assert.equal(one.replayProtectionSatisfied,false);
 assert.equal(two.replayProtectionSatisfied,false);
});
