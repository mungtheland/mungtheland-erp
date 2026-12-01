'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createHmac}=require('node:crypto');
const {PROJECT,FORM,PATH,MAX_BODY_BYTES,createDevTallyIngressDryRun:make}=
 require('./dev-tally-ingress-dry-run');
const HOST='mungtheland-dev-intake-uc.a.run.app'; // synthetic, not an existing service
const SECRET='synthetic-hmac-signing-secret-for-dry-run';
const instance=()=>make({signingSecret:SECRET,expectedHost:HOST});
const event=()=>({
 eventId:'DEV-EVENT-101',eventType:'FORM_RESPONSE',
 createdAt:'2026-12-01T09:01:00.000Z',
 data:{
  formId:FORM,submissionId:'DEV-SUB-101',responseId:'DEV-SUB-101',
  createdAt:'2026-12-01T09:00:00.000Z',
  fields:[{key:'SYNTHETIC-KEY',type:'INPUT_TEXT',value:'SYNTHETIC-PRIVATE-DATA'}]
 }
});
function signed(obj=event()){
 const rawBody=Buffer.from(JSON.stringify(obj),'utf8');
 const digest=createHmac('sha256',SECRET).update(JSON.stringify(obj)).digest('base64');
 return {method:'POST',pathname:PATH,
  headers:{host:HOST,'content-type':'application/json','tally-signature':digest},
  rawBody};
}
function safe(result){
 assert.equal(result.environment,'DEV');
 assert.equal(result.status,'NEEDS_REVIEW');
 assert.equal(result.readOnly,true);assert.equal(result.writes,0);
 for(const k of ['webhookDeliveryAcknowledged','replayProtectionSatisfied',
  'archiveWriteAuthorized','contractSignedVerified','erpApproved',
  'paymentEligible','passIssuable'])
  assert.equal(result[k],false);
 assert.equal(JSON.stringify(result).includes('SYNTHETIC-PRIVATE-DATA'),false);
 assert.equal(JSON.stringify(result).includes(SECRET),false);
}
test('fixed standalone path and internal Tally DEV form do not target production',()=>{
 assert.equal(PROJECT,'mungtheland-guardian-test');
 assert.equal(FORM,'F1Q94W');
 assert.notEqual(FORM,'OQGrdk');
 assert.equal(PATH,'/webhooks/dev/mungtheland-intake');
 assert.equal(MAX_BODY_BYTES,256*1024);
});
test('valid signed Tally payload yields 503: no durable receipts, never 2xx',()=>{
 const result=instance().inspect(signed());safe(result);
 assert.equal(result.httpStatus,503);
 assert.equal(result.providerSignatureVerified,true);
 assert.equal(result.reason,'DEV_WEBHOOK_DURABLE_RECEIPT_NOT_CONNECTED');
});
test('other form IDs cannot be accepted even when signed with same secret',()=>{
 for(const formId of ['PRzER1','VpJWxM','OQGrdk','PROD-INTERNAL-FORM']){
  const input=event();input.data.formId=formId;
  const result=instance().inspect(signed(input));safe(result);
  assert.equal(result.httpStatus,403);
  assert.equal(result.providerSignatureVerified,false);
 }
});
test('only one exact POST route exists, never broadens localhost server',()=>{
 for(const pathname of ['/','/partner-payment-login','/api/guardian/bookings',
  PATH+'?extra=1',PATH+'/other']){
  const result=instance().inspect({...signed(),pathname});safe(result);
  assert.equal(result.httpStatus,404);
 }
 for(const method of ['GET','HEAD','PUT','DELETE','PATCH','OPTIONS']){
  const result=instance().inspect({...signed(),method});safe(result);
  assert.equal(result.httpStatus,405);
 }
});
test('untrusted public host and non-JSON payloads rejected',()=>{
 const wrongHosts=['localhost:8787','mungtheland-prod-intake-uc.a.run.app',
  'google.com','mungtheland-dev-intake-uc.a.run.app:8080',''];
 for(const host of wrongHosts){
  const original=signed();
  const result=instance().inspect({...original,headers:{...original.headers,host}});safe(result);
  assert.equal(result.httpStatus,403);
 }
 for(const contentType of ['text/plain','application/x-www-form-urlencoded','']){
  const original=signed();
  const result=instance().inspect({...original,
   headers:{...original.headers,'content-type':contentType}});safe(result);
  assert.equal(result.httpStatus,415);
 }
});
test('missing or modified signature is rejected without exposing fields',()=>{
 const good=signed();
 for(const header of [undefined,'not-base64','A'.repeat(43)+'=']){
  const h={...good.headers};
  if(header===undefined)delete h['tally-signature'];else h['tally-signature']=header;
  const result=instance().inspect({...good,headers:h});safe(result);
  assert.equal(result.httpStatus,401);
 }
 const changed={...good,rawBody:Buffer.from(JSON.stringify({...event(),eventId:'OTHER'}))};
 const result=instance().inspect(changed);safe(result);
 assert.equal(result.httpStatus,401);
});
test('declared length and raw body limits checked before signature',()=>{
 const good=signed();
 const examples=[
  {...good,headers:{...good.headers,'content-length':'9999999'}},
  {...good,headers:{...good.headers,'content-length':'-1'}},
  {...good,headers:{...good.headers,'content-length':String(good.rawBody.length+1)}},
  {...good,rawBody:Buffer.alloc(MAX_BODY_BYTES+1)},
  {...good,rawBody:Buffer.alloc(0)},
  {...good,rawBody:'NOT A BUFFER'}
 ];
 for(const value of examples){
  const result=instance().inspect(value);safe(result);
  assert.equal(result.httpStatus,413);
 }
});
test('non-DEV projects and unsafe ingress destinations are rejected at construction',()=>{
 for(const args of [
  {},{signingSecret:SECRET,expectedHost:'localhost:8787'},
  {signingSecret:SECRET,expectedHost:'mungtheland-prod-intake-uc.a.run.app'},
  {signingSecret:SECRET,expectedHost:'mungtheland-dev-intake-uc.a.run.app:443'},
  {signingSecret:SECRET,expectedHost:'mungtheland-dev-intake.example.org'},
  {signingSecret:SECRET,expectedHost:HOST,projectId:'production'}
 ]){
  assert.throws(()=>make(args),/DEV_WEBHOOK_INGRESS_HOST_UNVERIFIED|DEV_TALLY_WEBHOOK_VERIFIER_NOT_CONFIGURED/);
 }
});
test('malformed JSON or non-Tally events never yield successful acknowledgment',()=>{
 const good=signed();
 const invalid=instance().inspect({...good,rawBody:Buffer.from('{bad')});
 safe(invalid);assert.equal(invalid.httpStatus,401);
 const changed=event();changed.eventType='FORM_DELETED';
 const other=instance().inspect(signed(changed));
 safe(other);assert.equal(other.httpStatus,403);
});
