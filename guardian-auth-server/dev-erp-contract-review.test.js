'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createDevErpContractReview}=require('./dev-erp-contract-review');
const pid='2j2Z97L',iid='o9JOLlM';
const linked=()=>({paymentSubmissionId:pid,intakeSubmissionId:iid,status:'INTAKE_REFERENCE_FOUND',
 reason:'VERIFIED_DEV_LINK',writes:0,paymentEligible:false});
const map=()=>({status:'BLOCKED',reason:'DEV_ERP_MAPPING_ROW_ABSENT',paymentSubmissionId:pid,
 readOnly:true,writes:0,erpApproved:false,signedContractVerified:false,paymentEligible:false,passIssuable:false});
const contract=()=>({status:'NEEDS_REVIEW',reason:'DEV_CONTRACT_ORIGINAL_AND_VERSION_UNVERIFIED',
 environment:'DEV',readOnly:true,writes:0,erpApproved:false,contractSignedVerified:false,
 paymentEligible:false,passIssuable:false,requiredConsentSelectionsPresent:5,
 signatureReferenceHttps:true,signerMatchesGuardian:true});
function fixture({rows=[linked()],snapshot={},mapping=map(),source=contract(),throwIn}={}){
 const calls=[];
 const service=createDevErpContractReview({
  reviewService:{list:async()=>{calls.push('link');if(throwIn==='link')throw Error('SECRET');return {environment:'DEV',readOnly:true,writes:0,rows,...snapshot};}},
  erpMappingReader:{inspect:async id=>{calls.push(['map',id]);if(throwIn==='map')throw Error('SECRET');return mapping;}},
  intakeContractReader:{inspect:async id=>{calls.push(['contract',id]);if(throwIn==='contract')throw Error('SECRET');return source;}}
 });
 return {service,calls};
}
test('verified token chooses intake ID; source and ERP diagnostics remain read-only and unapproved',async()=>{
 const f=fixture();const result=await f.service.inspect(pid);
 assert.equal(result.status,'NEEDS_REVIEW');
 assert.equal(result.reason,'DEV_ERP_AND_CONTRACT_VERIFICATION_PENDING');
 assert.equal(result.erpMappingReason,'DEV_ERP_MAPPING_ROW_ABSENT');
 assert.equal(result.contractSourceReason,'DEV_CONTRACT_ORIGINAL_AND_VERSION_UNVERIFIED');
 assert.equal(result.sourceRequiredConsentsPresent,5);
 assert.equal(result.sourceSignatureHttps,true);
 assert.equal(result.sourceSignerNameMatches,true);
 assert.equal(result.contractVersionVerified,false);
 assert.equal(result.originalSignaturePreservedVerified,false);
 assert.equal(result.erpApproved,false);
 assert.equal(result.contractSignedVerified,false);
 assert.equal(result.paymentEligible,false);
 assert.equal(result.passIssuable,false);
 assert.equal(result.writes,0);assert.equal(result.readOnly,true);
 assert.deepEqual(f.calls,['link',['map',pid],['contract',iid]]);
 assert.equal(JSON.stringify(result).includes('guardian'),false);
});
test('unverified or missing payment association blocks before source reads',async()=>{
 for(const rows of [[],[linked(),linked()],[{...linked(),status:'NEEDS_REVIEW'}],[{...linked(),intakeSubmissionId:null}]]){
  const f=fixture({rows});const x=await f.service.inspect(pid);
  assert.equal(x.status,'NEEDS_REVIEW');
  assert.equal(x.erpApproved,false);
  assert.equal(x.contractSignedVerified,false);
  assert.deepEqual(f.calls,['link']);
 }
});
test('client cannot smuggle an intake submission ID through the input',async()=>{
 const f=fixture();
 for(const input of ['',null,'not/a/valid/id'])assert.equal((await f.service.inspect(input)).reason,'DEV_PAYMENT_SUBMISSION_ID_INVALID');
 assert.equal(f.calls.length,0);
});
test('untrusted link source fails closed before contacting other readers',async()=>{
 const f=fixture({snapshot:{environment:'PROD'}});
 assert.equal((await f.service.inspect(pid)).reason,'DEV_LINKED_PAYMENT_SOURCE_INVALID');
 assert.deepEqual(f.calls,['link']);
});
test('forged ERP mapping approval, payments, or wrong ID fail closed',async()=>{
 for(const override of [{erpApproved:true},{writes:1},{paymentSubmissionId:'other-id'},
  {reason:'SYNTHETIC_SUCCESS'},{status:'LINKED'}]){
  const f=fixture({mapping:{...map(),...override}});
  assert.equal((await f.service.inspect(pid)).reason,'DEV_ERP_CONTRACT_SOURCES_UNTRUSTED');
 }
});
test('forged contract signed, version or payment flags fail closed',async()=>{
 for(const override of [{contractSignedVerified:true},{writes:1},
  {reason:'TRUSTED_SHEET_PAYLOAD_SECRET'},{status:'SIGNED'},{paymentEligible:true}]){
  const f=fixture({source:{...contract(),...override}});
  assert.equal((await f.service.inspect(pid)).reason,'DEV_ERP_CONTRACT_SOURCES_UNTRUSTED');
 }
});
test('source read failures do not expose private server diagnostics',async()=>{
 for(const throwIn of ['link','map','contract']){
  const f=fixture({throwIn});const r=await f.service.inspect(pid);
  assert.equal(r.reason,'DEV_ERP_CONTRACT_TRUSTED_READ_UNAVAILABLE');
  assert.equal(JSON.stringify(r).includes('SECRET'),false);
  assert.equal(r.paymentEligible,false);
 }
});
test('missing trusted readers cause construction error',()=>{
 assert.throws(()=>createDevErpContractReview({}),/DEV_ERP_CONTRACT_REVIEW_NOT_CONFIGURED/);
});
