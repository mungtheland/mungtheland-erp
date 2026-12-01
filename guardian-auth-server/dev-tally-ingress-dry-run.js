'use strict';
// DEV-only standalone Cloud Run ingress POLICY rehearsal (no HTTP listener).
// This pure gate is NOT wired into local-server.js and MUST NOT be deployed:
// even a valid signature returns 503 until durable replay and audit exist.
const {createDevTallyWebhookVerifier,MAX_BODY_BYTES}=
 require('./dev-tally-webhook-verifier');
const PROJECT='mungtheland-guardian-test';
const FORM='F1Q94W'; // DEV internal Tally form ID, not public /r/OQGrdk slug
const PATH='/webhooks/dev/mungtheland-intake';
const LABEL=/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
const response=(httpStatus,reason,extras={})=>Object.freeze({
 httpStatus,status:'NEEDS_REVIEW',reason,environment:'DEV',
 readOnly:true,writes:0,providerSignatureVerified:false,
 webhookDeliveryAcknowledged:false,replayProtectionSatisfied:false,
 archiveWriteAuthorized:false,contractSignedVerified:false,
 erpApproved:false,paymentEligible:false,passIssuable:false,...extras
});
function createDevTallyIngressDryRun({signingSecret,expectedHost,projectId=PROJECT}={}){
 if(projectId!==PROJECT||typeof expectedHost!=='string'||
  expectedHost.length>253||!expectedHost.startsWith('mungtheland-dev-')||
  !expectedHost.endsWith('.run.app')||
  expectedHost.split('.').some(x=>!LABEL.test(x))||
  expectedHost==='run.app')
  throw Error('DEV_WEBHOOK_INGRESS_HOST_UNVERIFIED');
 const verifier=createDevTallyWebhookVerifier({
  signingSecret,expectedFormId:FORM,projectId
 });
 return Object.freeze({inspect({method,pathname,headers,rawBody}={}){
  if(pathname!==PATH)return response(404,'DEV_WEBHOOK_ROUTE_NOT_FOUND');
  if(method!=='POST')return response(405,'DEV_WEBHOOK_METHOD_NOT_ALLOWED');
  if(headers?.host!==expectedHost)return response(403,'DEV_WEBHOOK_HOST_NOT_ALLOWED');
  const ct=headers?.['content-type'];
  if(typeof ct!=='string'||!/^application\/json(?:\s*;|\s*$)/i.test(ct))
   return response(415,'DEV_WEBHOOK_CONTENT_TYPE_INVALID');
  const declared=headers?.['content-length'];
  if(declared!==undefined &&
    (typeof declared!=='string'||!/^\d+$/.test(declared)||
     Number(declared)>MAX_BODY_BYTES||
     (Buffer.isBuffer(rawBody)&&Number(declared)!==rawBody.length)))
   return response(413,'DEV_WEBHOOK_BODY_LENGTH_INVALID');
  if(!Buffer.isBuffer(rawBody)||rawBody.length===0||rawBody.length>MAX_BODY_BYTES)
   return response(413,'DEV_WEBHOOK_BODY_INVALID');
  const result=verifier.verify({headers,rawBody});
  if(result.providerSignatureVerified!==true||
     result.sourceRecordAuthenticated!==true||
     result.formId!==FORM){
   const code=result.reason==='DEV_WEBHOOK_SOURCE_FORM_UNVERIFIED'?403:401;
   return response(code,'DEV_WEBHOOK_DELIVERY_REJECTED');
  }
  // Only authenticates one delivery. No durable event record is stored,
  // and the original display text cannot be derived from a current Tally page.
  // Never acknowledge a valid delivery until the independent, transactionally
  // durable receipt workflow is actually connected and verified.
  return response(503,'DEV_WEBHOOK_DURABLE_RECEIPT_NOT_CONNECTED',{
   providerSignatureVerified:true
  });
 }});
}
module.exports={PROJECT,FORM,PATH,MAX_BODY_BYTES,createDevTallyIngressDryRun};
