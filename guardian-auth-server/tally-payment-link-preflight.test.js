'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { validatePaymentSubmissionLink: check, DEV_FORM_ID, DEV_SPREADSHEET_ID } = require('./tally-payment-link-preflight');
const base = () => ({
 submission: { environment:'DEV',formId:DEV_FORM_ID,spreadsheetId:DEV_SPREADSHEET_ID,submissionId:'xVG4R95' },
 application: { source:'TRUSTED_ERP',status:'APPROVED',applicationId:'APP-TEST-001',contractId:'CON-TEST-001' },
 contract: { source:'TRUSTED_ERP',status:'SIGNED',applicationId:'APP-TEST-001',contractId:'CON-TEST-001' },
 existingLinks: []
});
test('missing ERP IDs remain NEEDS_REVIEW, with no writes',()=> {
 const p=base(); delete p.application; delete p.contract;
 assert.deepEqual([check(p).status,check(p).writes],['NEEDS_REVIEW',0]);
});
test('verified trusted IDs allow link planning, not payment',()=> {
 const r=check(base()); assert.equal(r.status,'LINK_READY'); assert.equal(r.paymentEligible,false); assert.equal(r.writes,0);
});
test('replay is idempotent',()=> {
 const p=base(); p.existingLinks=[{submissionId:'xVG4R95',applicationId:'APP-TEST-001',contractId:'CON-TEST-001',status:'LINKED'}];
 assert.equal(check(p).status,'REPLAY');
});
test('conflicting or duplicated links block',()=> {
 const p=base(); p.existingLinks=[{submissionId:'xVG4R95',applicationId:'APP-OTHER',contractId:'CON-OTHER',status:'LINKED'}];
 assert.equal(check(p).reason,'SUBMISSION_LINK_CONFLICT');
 p.existingLinks.push({...p.existingLinks[0]});
 assert.equal(check(p).reason,'DUPLICATE_SUBMISSION_HISTORY');
});
test('source and contract mismatches block',()=> {
 const p=base(); p.submission.formId='production'; assert.equal(check(p).reason,'DEV_SOURCE_UNVERIFIED');
 p.submission.formId=DEV_FORM_ID; p.contract.applicationId='APP-OTHER';
 assert.equal(check(p).reason,'CONTRACT_ID_UNVERIFIED');
});
test('target reuse blocks and history missing fails closed',()=> {
 const p=base(); p.existingLinks=[{submissionId:'another',applicationId:'APP-TEST-001',contractId:'CON-TEST-001',status:'LINKED'}];
 assert.equal(check(p).reason,'ERP_TARGET_ALREADY_LINKED');
 delete p.existingLinks; assert.equal(check(p).reason,'LINK_HISTORY_UNAVAILABLE');
});

test('existing unresolved review is not duplicated or automatically promoted',()=> {
 const p=base(); p.existingLinks=[{submissionId:'xVG4R95',applicationId:null,contractId:null,status:'NEEDS_REVIEW'}];
 const r=check(p);
 assert.equal(r.status,'NEEDS_REVIEW');
 assert.equal(r.reason,'EXISTING_REVIEW_REQUIRES_RESOLUTION');
 assert.equal(r.writes,0);
});

test('numeric and object IDs cannot bypass string validation',()=>{
 const p=base();p.submission.submissionId=123;
 assert.equal(check(p).reason,'DEV_SOURCE_UNVERIFIED');
 p.submission.submissionId='xVG4R95';p.application.applicationId={toString:()=> 'APP-TEST-001'};
 assert.equal(check(p).reason,'APPLICATION_ID_UNVERIFIED');
 p.application.applicationId='APP-TEST-001';p.contract.contractId=42;
 assert.equal(check(p).reason,'CONTRACT_ID_UNVERIFIED');
});
