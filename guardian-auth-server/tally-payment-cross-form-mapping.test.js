'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createDevCrossFormMappingReader}=require('./tally-payment-cross-form-mapping');
function setup(overrides={}){
 let calls=0;
 const mapping={source:'TRUSTED_ERP',environment:'DEV',status:'VERIFIED',
  paymentSubmissionId:'PAY-1',intakeSubmissionId:'INTAKE-9',
  applicationId:'APP-1',contractId:'CON-1',verifiedByServer:true,...overrides.mapping};
 const reader=createDevCrossFormMappingReader({
  readVerifiedMapping:async()=>{calls++;return overrides.missing?null:mapping;},
  readApprovedApplication:async()=>({source:'TRUSTED_ERP',status:'APPROVED',
   applicationId:'APP-1',intakeSubmissionId:overrides.appIntake||'INTAKE-9'}),
  readSignedContract:async()=>({source:'TRUSTED_ERP',status:'SIGNED',
   contractId:'CON-1',applicationId:overrides.contractApp||'APP-1'})
 });
 return {reader,calls:()=>calls};
}
test('separate intake and payment IDs are valid with a verified ERP mapping',async()=>{
 const result=await setup().reader.inspect('PAY-1');
 assert.equal(result.status,'VERIFIED_FOR_READ_ONLY_PREFLIGHT');
 assert.notEqual(result.paymentSubmissionId,result.intakeSubmissionId);
 assert.equal(result.writes,0);assert.equal(result.paymentEligible,false);
});
test('missing mapping fails closed',async()=>{
 assert.equal((await setup({missing:true}).reader.inspect('PAY-1')).reason,'EXPLICIT_CROSS_FORM_MAPPING_UNVERIFIED');
});
test('browser-like unverified mapping fails closed',async()=>{
 assert.equal((await setup({mapping:{verifiedByServer:false}}).reader.inspect('PAY-1')).reason,'EXPLICIT_CROSS_FORM_MAPPING_UNVERIFIED');
});
test('wrong payment ID fails closed',async()=>{
 assert.equal((await setup({mapping:{paymentSubmissionId:'PAY-2'}}).reader.inspect('PAY-1')).reason,'EXPLICIT_CROSS_FORM_MAPPING_UNVERIFIED');
});
test('application/intake mismatch fails closed',async()=>{
 assert.equal((await setup({appIntake:'INTAKE-OTHER'}).reader.inspect('PAY-1')).reason,'ERP_APPLICATION_CONTRACT_UNVERIFIED');
});
test('contract/application mismatch fails closed',async()=>{
 assert.equal((await setup({contractApp:'APP-OTHER'}).reader.inspect('PAY-1')).reason,'ERP_APPLICATION_CONTRACT_UNVERIFIED');
});
test('invalid submission ID does not access ERP',async()=>{
 const x=setup();assert.equal((await x.reader.inspect('not valid')).reason,'PAYMENT_SUBMISSION_ID_INVALID');assert.equal(x.calls(),0);
});
