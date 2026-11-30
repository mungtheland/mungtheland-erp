'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {DEV_FORM_ID,DEV_SPREADSHEET_ID}=require('./tally-payment-link-preflight');
const {HEADERS,SHEET_NAME}=require('./tally-payment-link-writer');
const {createDevPaymentReviewPreflight}=require('./tally-payment-review-preflight');
function fixture(options={}){
 let reads=0;
 const row=['xVG4R95','','','','','','NEEDS_REVIEW','',''];
 const ports={spreadsheetId:DEV_SPREADSHEET_ID,sheetName:SHEET_NAME,
  partnerSubjectIds:['owner-A','owner-B'],
  authenticate:async()=>options.unauthorized?{verified:false}:{verified:true,status:'active',role:'co-owner',subjectId:'owner-A'},
  readSnapshot:async()=>{reads++;return {headers:[...HEADERS],rows:options.duplicate?[row,row]:[row]};},
  inspectCrossFormMapping:async()=>options.missingCrossForm?null:{status:'VERIFIED_FOR_READ_ONLY_PREFLIGHT',paymentSubmissionId:options.wrongPayment?'OTHER':'xVG4R95',intakeSubmissionId:'INTAKE-TEST',applicationId:options.wrongApplication?'APP-OTHER':'APP-TEST',contractId:'CON-TEST'},
  loadApplication:async()=>options.missingERP?null:{source:'TRUSTED_ERP',status:'APPROVED',applicationId:'APP-TEST',contractId:'CON-TEST',intakeSubmissionId:options.wrongIntake?'INTAKE-OTHER':'INTAKE-TEST',sourceSubmissionId:options.wrongMapping?'OTHER':'xVG4R95',submissionMappingVerified:!options.unverifiedMapping},
  loadContract:async()=>({source:'TRUSTED_ERP',status:'SIGNED',applicationId:'APP-TEST',contractId:'CON-TEST'})
 };
 const submission={environment:'DEV',formId:DEV_FORM_ID,spreadsheetId:DEV_SPREADSHEET_ID,submissionId:'xVG4R95'};
 return {ports,submission,inspect:()=>createDevPaymentReviewPreflight(ports).inspect({submission,idToken:'synthetic-token'}),getReads:()=>reads};
}
test('trusted matching ERP snapshots yield read-only readiness',async()=>{
 const f=fixture();const r=await f.inspect();
 assert.equal(r.status,'READY_FOR_SEPARATE_CAS');assert.equal(r.writes,0);assert.equal(r.paymentEligible,false);
});
test('missing ERP mapping cannot pass',async()=>{
 const f=fixture({missingERP:true});assert.equal((await f.inspect()).reason,'ERP_APPLICATION_CONTRACT_UNVERIFIED');
});
test('unauthorized principal blocked before sheet read',async()=>{
 const f=fixture({unauthorized:true});assert.equal((await f.inspect()).reason,'CO_OWNER_PERMISSION_REQUIRED');assert.equal(f.getReads(),0);
});
test('duplicate review rows block',async()=>{
 const f=fixture({duplicate:true});assert.equal((await f.inspect()).reason,'DUPLICATE_SUBMISSION_HISTORY');
});
test('production form blocked',async()=>{
 const f=fixture();f.submission.formId='production';
 assert.equal((await f.inspect()).reason,'DEV_SOURCE_UNVERIFIED');assert.equal(f.getReads(),0);
});

test('unverified submission-to-ERP mapping fails closed',async()=>{
 const f=fixture({unverifiedMapping:true});
 assert.equal((await f.inspect()).reason,'ERP_APPLICATION_CONTRACT_UNVERIFIED');
});
test('ERP mapping to a different submission fails closed',async()=>{
 const f=fixture({wrongMapping:true});
 assert.equal((await f.inspect()).reason,'ERP_APPLICATION_CONTRACT_UNVERIFIED');
});

test('missing verified cross-form mapping blocks even approved ERP application',async()=>{
 const f=fixture({missingCrossForm:true});assert.equal((await f.inspect()).reason,'EXPLICIT_CROSS_FORM_MAPPING_UNVERIFIED');
});
test('mapping to a different payment submission blocks',async()=>{
 const f=fixture({wrongPayment:true});assert.equal((await f.inspect()).reason,'EXPLICIT_CROSS_FORM_MAPPING_UNVERIFIED');
});
test('mapping to a different ERP application blocks',async()=>{
 const f=fixture({wrongApplication:true});assert.equal((await f.inspect()).reason,'ERP_APPLICATION_CONTRACT_UNVERIFIED');
});

test('mapping to a different intake submission blocks',async()=>{
 const f=fixture({wrongIntake:true});assert.equal((await f.inspect()).reason,'ERP_APPLICATION_CONTRACT_UNVERIFIED');
});
test('missing cross-form inspection port fails configuration',async()=>{
 const f=fixture();delete f.ports.inspectCrossFormMapping;
 const result=await f.inspect();assert.equal(result.reason,'PREFLIGHT_NOT_CONFIGURED');assert.equal(f.getReads(),0);
});
