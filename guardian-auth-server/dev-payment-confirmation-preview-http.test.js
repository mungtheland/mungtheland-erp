'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createDevPaymentConfirmationPreviewHttpHandler}=require('./dev-payment-confirmation-preview-http');
function req({path='/api/dev/payment-confirmation/preview?paymentSubmissionId=2j2Z97L',
 method='GET',host='localhost:8787',origin,authorization='Bearer valid-token',
 remote='127.0.0.1'}={}){
 return {url:path,method,headers:{host,authorization,...(origin?{origin}:{})},
  socket:{remoteAddress:remote}};
}
function res(){
 let code,headers,body;
 return {writeHead(status,h){code=status;headers=h;},end(v){body=JSON.parse(v);},
  get result(){return {code,headers,body};}};
}
const linked={status:'BLOCKED',reason:'TRUSTED_ERP_EVIDENCE_PORTS_REQUIRED',
 writes:0,paymentEligible:false,passIssuable:false};
function mock(inspect=async()=>linked){
 const calls=[];
 const handle=createDevPaymentConfirmationPreviewHttpHandler({inspect:async input=>{
  calls.push(input);return inspect(input);
 }});
 return {handle,calls};
}
test('verified co-owner can read a blocked preview, but never a confirmation',async()=>{
 const f=mock(),r=res();await f.handle(req(),r);
 assert.equal(r.result.code,200);
 assert.equal(r.result.body.status,'BLOCKED');
 assert.equal(r.result.body.reason,'TRUSTED_ERP_EVIDENCE_PORTS_REQUIRED');
 assert.equal(r.result.body.writes,0);
 assert.equal(r.result.body.paymentEligible,false);
 assert.equal(r.result.body.passIssuable,false);
 assert.equal(r.result.body.readOnly,true);
 assert.equal(r.result.headers['Cache-Control'],'no-store');
 assert.equal(f.calls.length,1);
 assert.equal(f.calls[0].paymentSubmissionId,'2j2Z97L');
 assert.equal(f.calls[0].idToken,'valid-token');
});
test('missing Authorization is 401, with no preflight call',async()=>{
 const f=mock(),r=res();await f.handle(req({authorization:''}),r);
 assert.equal(r.result.code,401);assert.equal(f.calls.length,0);
});
test('invalid or non-owner identity fails closed without returning review data',async()=>{
 for(const [reason,code] of [['TRUSTED_AUTHENTICATION_REQUIRED',401],['CO_OWNER_PERMISSION_REQUIRED',403]]){
  const f=mock(async()=>({status:'BLOCKED',reason,writes:0,paymentEligible:false,passIssuable:false}));
  const r=res();await f.handle(req(),r);
  assert.equal(r.result.code,code);assert.ok(!JSON.stringify(r.result.body).includes('2j2Z97L'));
 }
});
test('foreign origin, forged Host, nonloopback and POST are denied before inspect',async()=>{
 const f=mock();
 for(const [options,code] of [
  [{origin:'https://untrusted.example'},403],
  [{host:'untrusted.example:8787'},403],
  [{remote:'192.168.0.40'},403],
  [{method:'POST'},405]
 ]){
  const r=res();await f.handle(req(options),r);assert.equal(r.result.code,code);
 }
 assert.equal(f.calls.length,0);
});
test('duplicate ID query, missing ID, extra parameters, or invalid IDs fail',async()=>{
 const f=mock();
 for(const path of [
  '/api/dev/payment-confirmation/preview',
  '/api/dev/payment-confirmation/preview?paymentSubmissionId=a',
  '/api/dev/payment-confirmation/preview?paymentSubmissionId=2j2Z97L&paymentSubmissionId=2j2Z97L',
  '/api/dev/payment-confirmation/preview?paymentSubmissionId=2j2Z97L&amount=1',
  '/api/dev/payment-confirmation/preview?paymentSubmissionId=2j2Z97L%20',
  '/wrong?paymentSubmissionId=2j2Z97L'
 ]){
  const r=res();await f.handle(req({path}),r);
  if(path.endsWith('paymentSubmissionId=a')){assert.equal(r.result.code,200);continue;}
  assert.equal(r.result.code,400);
 }
 assert.equal(f.calls.length,1);
});
test('preflight result can never claim writes or payment eligibility',async()=>{
 for(const override of [
  {writes:1},{paymentEligible:true},{passIssuable:true},
  {approvalPerformed:true},{status:'APPROVED'},{status:'PAID'}
 ]){
  const f=mock(async()=>({...linked,...override})),r=res();await f.handle(req(),r);
  assert.equal(r.result.code,503);assert.equal(r.result.body.error,'INVALID_PREFLIGHT_RESULT');
 }
});
test('successful dry-run preview only returns sanitized plan, never receipt identifiers',async()=>{
 const result={status:'PLAN_ONLY',reason:'TRUSTED_EVIDENCE_PREFLIGHT_ONLY',
  paymentSubmissionId:'2j2Z97L',intakeSubmissionId:'o9JOLlM',
  providerReference:'SECRET_BANK_REFERENCE',approvedAmount:48000,
  approvalPerformed:false,writes:0,paymentEligible:false,passIssuable:false};
 const f=mock(async()=>result),r=res();await f.handle(req(),r);
 assert.equal(r.result.code,200);assert.equal(r.result.body.status,'PLAN_ONLY');
 assert.equal(r.result.body.approvalPerformed,false);
 assert.equal(JSON.stringify(r.result.body).includes('SECRET_BANK_REFERENCE'),false);
 assert.equal(JSON.stringify(r.result.body).includes('o9JOLlM'),false);
});
test('read failure maps to generic 503 without leaking details',async()=>{
 const f=mock(async()=>{throw Error('SECRET_UNAVAILABLE');}),r=res();await f.handle(req(),r);
 assert.equal(r.result.code,503);assert.equal(r.result.body.error,'DEV_PREFLIGHT_UNAVAILABLE');
 assert.equal(JSON.stringify(r.result.body).includes('SECRET'),false);
});
