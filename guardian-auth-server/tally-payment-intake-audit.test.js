'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {auditDevPaymentSubmissionMapping,DEV_INTAKE_SHEET_ID,DEV_PAYMENT_SHEET_ID}=require('./tally-payment-intake-audit');
const intake={spreadsheetId:DEV_INTAKE_SHEET_ID,sheetName:'시트1',headers:['Submission ID','Respondent ID'],rows:[['5XN2leQ','test'],['4aZj0ZA','test']]};
const review={spreadsheetId:DEV_PAYMENT_SHEET_ID,sheetName:'DEV_ID_연결검토',
 headers:['sourceSubmissionId','paymentRequestId','applicationId','contractId','productId','catalogVersion','linkStatus','reviewReason','updatedAtServer'],
 rows:[['xVG4R95','','','','','','NEEDS_REVIEW','','']]};
test('real DEV fixture stays blocked without an exact intake submission',()=>{
 const result=auditDevPaymentSubmissionMapping({intake,review});
 assert.equal(result.status,'READ_ONLY_AUDIT');
 assert.equal(result.findings[0].reason,'NO_EXACT_INTAKE_SUBMISSION_MATCH');
 assert.equal(result.findings[0].intakeMatches,0);
 assert.equal(result.writes,0);
 assert.equal(result.paymentEligible,false);
});
test('even exact matching IDs do not establish a trusted ERP contract',()=>{
 const result=auditDevPaymentSubmissionMapping({intake:{...intake,rows:[['xVG4R95']]},review});
 assert.equal(result.findings[0].reason,'EXACT_SUBMISSION_MATCH_NOT_SUFFICIENT_FOR_ERP_CONTRACT_LINK');
 assert.equal(result.findings[0].status,'NEEDS_REVIEW');
});
test('unknown spreadsheet is blocked',()=>{
 const result=auditDevPaymentSubmissionMapping({intake:{...intake,spreadsheetId:'other'},review});
 assert.equal(result.status,'BLOCKED');assert.equal(result.writes,0);
});
test('changed review schema is blocked',()=>{
 const result=auditDevPaymentSubmissionMapping({intake,review:{...review,headers:['other']}});
 assert.equal(result.status,'BLOCKED');
});
