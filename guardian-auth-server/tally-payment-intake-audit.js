'use strict';
// DEV-only read-only diagnostic. Intake and payment are distinct Tally forms;
// their submission IDs must NEVER be compared for equality to establish a link.
const DEV_INTAKE_SHEET_ID='1E0HjSRuAkiX1MNJBCllhewOH1kJ8pxHRHbVpccBFHnk';
const DEV_PAYMENT_SHEET_ID='1bnBBzAEOKxk_YnSKKMpCL5iBYLT9-I8Op51N8W37Z2k';
const REVIEW_HEADERS=['sourceSubmissionId','paymentRequestId','applicationId','contractId',
 'productId','catalogVersion','linkStatus','reviewReason','updatedAtServer'];
const validId=x=>typeof x==='string'&&/^[A-Za-z0-9._:-]{1,160}$/.test(x);
function auditDevPaymentSubmissionMapping({intake,review}={}){
 if(!intake||intake.spreadsheetId!==DEV_INTAKE_SHEET_ID||
  intake.sheetName!=='시트1'||!Array.isArray(intake.headers)||
  intake.headers[0]!=='Submission ID'||!Array.isArray(intake.rows)||
  !review||review.spreadsheetId!==DEV_PAYMENT_SHEET_ID||
  review.sheetName!=='DEV_ID_연결검토'||!Array.isArray(review.headers)||
  review.headers.length!==REVIEW_HEADERS.length||
  REVIEW_HEADERS.some((h,i)=>review.headers[i]!==h)||
  !Array.isArray(review.rows))return Object.freeze({status:'BLOCKED',reason:'DEV_SOURCE_SCHEMA_UNVERIFIED',writes:0,paymentEligible:false});
 if(intake.rows.some(r=>!Array.isArray(r)||!validId(r[0]))||
  review.rows.some(r=>!Array.isArray(r)||r.length>REVIEW_HEADERS.length||!validId(r[0])))
  return Object.freeze({status:'BLOCKED',reason:'DEV_SOURCE_ROW_INVALID',writes:0,paymentEligible:false});
 const intakeIds=intake.rows.map(r=>r[0]);
 if(new Set(intakeIds).size!==intakeIds.length||
  new Set(review.rows.map(r=>r[0])).size!==review.rows.length)
  return Object.freeze({status:'BLOCKED',reason:'DUPLICATE_SOURCE_SUBMISSION_ID',writes:0,paymentEligible:false});
 const findings=review.rows.map(r=>Object.freeze({
  paymentSubmissionId:r[0],
  intakeSubmissionId:null,
  status:'NEEDS_REVIEW',
  reason:'EXPLICIT_TRUSTED_CROSS_FORM_MAPPING_REQUIRED'
 }));
 return Object.freeze({status:'READ_ONLY_AUDIT',writes:0,paymentEligible:false,
  intakeSubmissionCount:intakeIds.length,findings});
}
module.exports={auditDevPaymentSubmissionMapping,DEV_INTAKE_SHEET_ID,DEV_PAYMENT_SHEET_ID};
