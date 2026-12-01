'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createDevErpContractHttpHandler}=require('./dev-erp-contract-http');
const paymentId='2j2Z97L',url='/api/dev/erp-contract/readiness?paymentSubmissionId='+paymentId;
const success=()=>({status:'NEEDS_REVIEW',environment:'DEV',
 reason:'DEV_ERP_AND_CONTRACT_VERIFICATION_PENDING',
 readOnly:true,writes:0,erpApproved:false,contractSignedVerified:false,
 paymentEligible:false,passIssuable:false,paymentSubmissionId:paymentId,
 erpMappingReason:'DEV_ERP_MAPPING_ROW_ABSENT',
 contractSourceReason:'DEV_CONTRACT_ORIGINAL_AND_VERSION_UNVERIFIED',
 sourceRequiredConsentsPresent:5,sourceSignatureHttps:true,
 sourceSignerNameMatches:true,
 rawSignatureUrl:'SECRET_HTTPS_SIGNATURE_LINK',
 guardianPhone:'SECRET_PHONE'});
function req(overrides={}){
 return {url,method:'GET',socket:{remoteAddress:'127.0.0.1'},
  headers:{host:'localhost:8787',authorization:'Bearer TEST_TOKEN'},...overrides,
  headers:{host:'localhost:8787',authorization:'Bearer TEST_TOKEN',...overrides.headers}};
}
function reply(){
 let code,headers,body;
 return {writeHead(v,h){code=v;headers=h;},end(x){body=JSON.parse(x);},
  get(){return {code,headers,body}}};
}
function fixture({role='co-owner',validAuth=true,throwAuth=false,
 result=success(),throwRead=false}={}){
 const calls=[];
 const handle=createDevErpContractHttpHandler({
  service:{inspect:async id=>{calls.push(['inspect',id]);if(throwRead)throw Error('SECRET_READ_FAIL');return result;}},
  authenticatePartnerPayment:async token=>{
   calls.push(['auth',token]);
   if(throwAuth)throw Error('SECRET_INVALID_TOKEN');
   return validAuth?{verified:true,status:'active',role,subjectId:'OWNER-001'}:null;
  },
  partnerSubjectIds:['OWNER-001','OWNER-002']
 });
 return {handle,calls};
}
test('authenticated co-owner can read a sanitized pending result with zero writes',async()=>{
 const f=fixture(),res=reply();await f.handle(req(),res);
 const r=res.get();assert.equal(r.code,200);
 assert.equal(r.body.status,'NEEDS_REVIEW');
 assert.equal(r.body.erpMappingReason,'DEV_ERP_MAPPING_ROW_ABSENT');
 assert.equal(r.body.contractSourceReason,'DEV_CONTRACT_ORIGINAL_AND_VERSION_UNVERIFIED');
 assert.equal(r.body.sourceRequiredConsentsPresent,5);
 assert.equal(r.body.contractSignedVerified,false);assert.equal(r.body.erpApproved,false);
 assert.equal(r.body.paymentEligible,false);assert.equal(r.body.passIssuable,false);
 assert.equal(r.body.writes,0);
 assert.equal(r.headers['Cache-Control'],'no-store');
 assert.equal(JSON.stringify(r.body).includes('SECRET'),false);
 assert.deepEqual(f.calls,[['auth','TEST_TOKEN'],['inspect',paymentId]]);
});
test('missing and invalid Firebase tokens fail before any source reads',async()=>{
 const f=fixture();const r=reply();await f.handle(req({headers:{authorization:''}}),r);
 assert.equal(r.get().code,401);assert.equal(f.calls.length,0);
 const g=fixture({throwAuth:true}),s=reply();await g.handle(req(),s);
 assert.equal(s.get().code,401);assert.equal(g.calls.length,1);
});
test('non-owner authenticated identity is denied before source reads',async()=>{
 const f=fixture({role:'staff'}),r=reply();await f.handle(req(),r);
 assert.equal(r.get().code,403);assert.equal(f.calls.length,1);
});
test('remote, forged host, foreign origin and write method are blocked',async()=>{
 const f=fixture();
 for(const [overrides,expected] of [
  [{socket:{remoteAddress:'203.0.113.2'}},403],
  [{headers:{host:'attacker.example:8787'}},403],
  [{headers:{origin:'https://attacker.example'}},403],
  [{method:'POST'},405],
  [{method:'PUT'},405]
 ]){
  const r=reply();await f.handle(req(overrides),r);
  assert.equal(r.get().code,expected);
 }
 assert.equal(f.calls.length,0);
});
test('bad query parameters cannot change the linked intake ID',async()=>{
 const f=fixture();
 for(const u of [
  '/api/dev/erp-contract/readiness',
  '/api/dev/erp-contract/readiness?paymentSubmissionId=2j2Z97L&intakeSubmissionId=other',
  '/api/dev/erp-contract/readiness?paymentSubmissionId=2j2Z97L&paymentSubmissionId=other',
  '/api/dev/erp-contract/readiness?paymentSubmissionId=bad/id',
  '/different?paymentSubmissionId=2j2Z97L'
 ]){
  const r=reply();await f.handle(req({url:u}),r);assert.equal(r.get().code,400);
 }
 assert.equal(f.calls.length,0);
});
test('untrusted result that claims approval or writes fails closed',async()=>{
 for(const override of [{erpApproved:true},{contractSignedVerified:true},{writes:1},
  {paymentEligible:true},{passIssuable:true},{environment:'PROD'},{status:'SIGNED'}]){
  const f=fixture({result:{...success(),...override}}),r=reply();
  await f.handle(req(),r);
  assert.equal(r.get().code,503);assert.equal(r.get().body.error,'DEV_ERP_CONTRACT_RESULT_UNVERIFIED');
 }
});
test('forged source reason text is not returned to browser',async()=>{
 const f=fixture({result:{...success(),
  erpMappingReason:'SECRET_INTERNAL_ERP',
  contractSourceReason:'SECRET_SIGNATURE_TOKEN'}}),r=reply();
 await f.handle(req(),r);
 assert.equal(r.get().code,200);
 assert.equal(r.get().body.erpMappingReason,null);
 assert.equal(r.get().body.contractSourceReason,null);
 assert.equal(JSON.stringify(r.get().body).includes('SECRET'),false);
});
test('source failure is generic with no sensitive details',async()=>{
 const f=fixture({throwRead:true}),r=reply();await f.handle(req(),r);
 assert.equal(r.get().code,503);
 assert.equal(JSON.stringify(r.get().body).includes('SECRET'),false);
});
test('constructor rejects missing co-owner allowlist and auth',()=>{
 assert.throws(()=>createDevErpContractHttpHandler({}),/DEV_ERP_CONTRACT_HTTP_NOT_CONFIGURED/);
});
