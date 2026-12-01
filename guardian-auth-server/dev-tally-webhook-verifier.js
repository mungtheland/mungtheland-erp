'use strict';
// DEV-only Tally webhook verification. Pure helper; NO HTTP route, persistence,
// contract approval, payment confirmation, or linkage to operating forms.
// Tally documents HMAC-SHA256(JSON.stringify(parsedPayload)) as base64 in
// Tally-Signature; never assume a Sheets row or public form is authenticated.
const {createHmac,timingSafeEqual}=require('node:crypto');
const PROJECT='mungtheland-guardian-test';
const MAX_BODY_BYTES=256*1024;
const ID=/^[A-Za-z0-9._:-]{1,160}$/;
const SIG=/^[A-Za-z0-9+/]{43}=$/;
const TS=/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/;
const blocked=reason=>Object.freeze({
 status:'NEEDS_REVIEW',reason,environment:'DEV',readOnly:true,writes:0,
 providerSignatureVerified:false,sourceRecordAuthenticated:false,
 sourceRecordImmutable:false,submissionTermsCaptured:false,
 replayProtectionSatisfied:false,archiveWriteAuthorized:false,
 contractSignedVerified:false,erpApproved:false,
 paymentEligible:false,passIssuable:false
});
const validTime=value=>typeof value==='string'&&TS.test(value)&&
 Number.isFinite(Date.parse(value))&&
 new Date(value).toISOString().slice(0,19)===value.slice(0,19);
function createDevTallyWebhookVerifier({signingSecret,expectedFormId,projectId=PROJECT}={}){
 if(projectId!==PROJECT||typeof signingSecret!=='string'||
    signingSecret.length<24||signingSecret.length>512||
    !ID.test(expectedFormId||''))
  throw Error('DEV_TALLY_WEBHOOK_VERIFIER_NOT_CONFIGURED');
 const secret=Buffer.from(signingSecret,'utf8');
 return Object.freeze({verify({headers,rawBody}={}){
  if(!Buffer.isBuffer(rawBody)||rawBody.length===0||rawBody.length>MAX_BODY_BYTES)
   return blocked('DEV_WEBHOOK_BODY_INVALID');
  const contentType=headers?.['content-type'];
  if(typeof contentType!=='string'||!/^application\/json(?:\s*;|\s*$)/i.test(contentType))
   return blocked('DEV_WEBHOOK_CONTENT_TYPE_INVALID');
  const received=headers?.['tally-signature'];
  if(typeof received!=='string'||!SIG.test(received))
   return blocked('DEV_WEBHOOK_SIGNATURE_INVALID');
  let payload;
  try{
   const str=rawBody.toString('utf8');
   if(!Buffer.from(str,'utf8').equals(rawBody))throw Error('invalid utf8');
   payload=JSON.parse(str);
  }catch(_){return blocked('DEV_WEBHOOK_JSON_INVALID');}
  if(!payload||Array.isArray(payload)||typeof payload!=='object')
   return blocked('DEV_WEBHOOK_JSON_INVALID');
  // Match Tally's documented signing example, which serializes parsed JSON.
  const digest=createHmac('sha256',secret).update(JSON.stringify(payload)).digest();
  const supplied=Buffer.from(received,'base64');
  if(supplied.length!==digest.length||
     !timingSafeEqual(supplied,digest))
   return blocked('DEV_WEBHOOK_SIGNATURE_INVALID');
  const data=payload.data;
  if(payload.eventType!=='FORM_RESPONSE'||
     !ID.test(payload.eventId||'')||
     !validTime(payload.createdAt)||
     !data||Array.isArray(data)||typeof data!=='object'||
     data.formId!==expectedFormId||
     !ID.test(data.submissionId||'')||
     data.responseId!==data.submissionId||
     !validTime(data.createdAt)||
     !Array.isArray(data.fields)||
     data.fields.length>300)
   return blocked('DEV_WEBHOOK_SOURCE_FORM_UNVERIFIED');
  // We can authenticate only this delivery and its identifiers. There is no
  // durable replay ledger, submission-time *displayed* terms capture, or
  // immutable evidence store. Never elevate signature proof to contract proof.
  return Object.freeze({
   ...blocked('DEV_WEBHOOK_SIGNATURE_CONFIRMED_ONLY'),
   providerSignatureVerified:true,
   sourceRecordAuthenticated:true,
   formId:data.formId,
   submissionId:data.submissionId,
   eventId:payload.eventId,
   sourceCreatedAt:data.createdAt
  });
 }});
}
module.exports={PROJECT,MAX_BODY_BYTES,createDevTallyWebhookVerifier};
