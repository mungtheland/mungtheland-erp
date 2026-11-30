'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {auditDevPaymentSubmissionMapping,DEV_INTAKE_SHEET_ID,DEV_PAYMENT_SHEET_ID}=require('./tally-payment-intake-audit');
const intake={spreadsheetId:DEV_INTAKE_SHEET_ID,sheetName:'시트1',headers:['Submission ID','Respondent ID'],rows:[['5XN2leQ','test'],['4aZj0ZA','test']]};
const review={spreadsheetId:DEV_PAYMENT_SHEET_ID,sheetName:'DEV_ID_연결검토',
 headers:['sourceSubmissionId','paymentRequestId','applicationId','contractId','productId','catalogVersion','linkStatus','reviewReason','updatedAtServer'],
 rows:[['xVG4R95','','','','','','NEEDS_REVIEW','','']]};
test('distinct form IDs are expected; explicit trusted cross-form mapping is required',()=>{
 const result=auditDevPaymentSubmissionMapping({intake,review});
 assert.equal(result.status,'READ_ONLY_AUDIT');
 assert.equal(result.intakeSubmissionCount,2);
 assert.equal(result.findings[0].paymentSubmissionId,'xVG4R95');
 assert.equal(result.findings[0].intakeSubmissionId,null);
 assert.equal(result.findings[0].reason,'EXPLICIT_TRUSTED_CROSS_FORM_MAPPING_REQUIRED');
 assert.equal(result.writes,0);
 assert.equal(result.paymentEligible,false);
});
test('matching IDs across forms do not establish a trusted link',()=>{
 const result=auditDevPaymentSubmissionMapping({intake:{...intake,rows:[['xVG4R95']]},review});
 assert.equal(result.findings[0].reason,'EXPLICIT_TRUSTED_CROSS_FORM_MAPPING_REQUIRED');
 assert.equal(result.findings[0].status,'NEEDS_REVIEW');
});
test('unknown spreadsheet is blocked',()=>{
 const result=auditDevPaymentSubmissionMapping({intake:{...intake,spreadsheetId:'other'},review});
 assert.equal(result.status,'BLOCKED');
});
test('changed review schema is blocked',()=>{
 const result=auditDevPaymentSubmissionMapping({intake,review:{...review,headers:['other']}});
 assert.equal(result.status,'BLOCKED');
});
test('duplicate intake submissions are blocked',()=>{
 const result=auditDevPaymentSubmissionMapping({intake:{...intake,rows:[['4aZj0ZA'],['4aZj0ZA']]},review});
 assert.equal(result.reason,'DUPLICATE_SOURCE_SUBMISSION_ID');
});
test('duplicate payment submissions are blocked',()=>{
 const result=auditDevPaymentSubmissionMapping({intake,review:{...review,rows:[review.rows[0],review.rows[0]]}});
 assert.equal(result.reason,'DUPLICATE_SOURCE_SUBMISSION_ID');
});
