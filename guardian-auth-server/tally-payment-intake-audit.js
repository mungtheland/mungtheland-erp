'use strict';
// Read-only audit of the currently isolated DEV intake/payment submissions.
// Does not infer an ERP applicationId or contractId from names, phone numbers,
// respondent IDs, signatures, or chronological proximity.
const DEV_INTAKE_SHEET_ID='1E0HjSRuAkiX1MNJBCllhewOH1kJ8pxHRHbVpccBFHnk';
const DEV_PAYMENT_SHEET_ID='1bnBBzAEOKxk_YnSKKMpCL5iBYLT9-I8Op51N8W37Z2k';
function auditDevPaymentSubmissionMapping({intake,review}={}){
 if(!intake||intake.spreadsheetId!==DEV_INTAKE_SHEET_ID||
  intake.sheetName!=='시트1'||!Array.isArray(intake.headers)||
  intake.headers[0]!=='Submission ID'||!Array.isArray(intake.rows)||
  !review||review.spreadsheetId!==DEV_PAYMENT_SHEET_ID||
  review.sheetName!=='DEV_ID_연결검토'||!Array.isArray(review.headers)||
  review.headers[0]!=='sourceSubmissionId'||review.headers[2]!=='applicationId'||
  review.headers[3]!=='contractId'||review.headers[6]!=='linkStatus'||
  !Array.isArray(review.rows))return {status:'BLOCKED',reason:'DEV_SOURCE_SCHEMA_UNVERIFIED',writes:0};
 const intakeIds=intake.rows.map(r=>r[0]).filter(x=>typeof x==='string'&&x);
 const findings=review.rows.map(r=>{
  const id=r[0];const intakeMatches=intakeIds.filter(x=>x===id).length;
  return Object.freeze({submissionId:id,intakeMatches,
   status:'NEEDS_REVIEW',reason:intakeMatches===0?'NO_EXACT_INTAKE_SUBMISSION_MATCH':
   'EXACT_SUBMISSION_MATCH_NOT_SUFFICIENT_FOR_ERP_CONTRACT_LINK'});
 });
 return Object.freeze({status:'READ_ONLY_AUDIT',writes:0,paymentEligible:false,findings});
}
module.exports={auditDevPaymentSubmissionMapping,DEV_INTAKE_SHEET_ID,DEV_PAYMENT_SHEET_ID};
