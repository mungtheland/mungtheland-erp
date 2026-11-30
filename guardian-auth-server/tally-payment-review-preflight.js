'use strict';
const {DEV_FORM_ID,DEV_SPREADSHEET_ID}=require('./tally-payment-link-preflight');
const {HEADERS,SHEET_NAME}=require('./tally-payment-link-writer');
const ID=/^[A-Za-z0-9._:-]{1,160}$/;
const valid=v=>typeof v==='string'&&ID.test(v);
const fail=reason=>Object.freeze({status:'NEEDS_REVIEW',reason,writes:0,paymentEligible:false});
/**
 * Read-only preflight for a verified co-owner. Never accepts ERP IDs from the
 * request and never performs a Sheets write or grants payment eligibility.
 */
function createDevPaymentReviewPreflight(ports={}){
 const {spreadsheetId,sheetName,authenticate,partnerSubjectIds,readSnapshot,loadApplication,loadContract,inspectCrossFormMapping}=ports;
 const ready=spreadsheetId===DEV_SPREADSHEET_ID&&sheetName===SHEET_NAME&&
  [authenticate,readSnapshot,loadApplication,loadContract,inspectCrossFormMapping].every(x=>typeof x==='function')&&
  Array.isArray(partnerSubjectIds)&&partnerSubjectIds.length===2&&
  new Set(partnerSubjectIds).size===2&&partnerSubjectIds.every(valid);
 return Object.freeze({async inspect({submission,idToken}={}){
  if(!ready)return fail('PREFLIGHT_NOT_CONFIGURED');
  if(!submission||submission.environment!=='DEV'||submission.formId!==DEV_FORM_ID||
   submission.spreadsheetId!==DEV_SPREADSHEET_ID||!valid(submission.submissionId))
   return fail('DEV_SOURCE_UNVERIFIED');
  if(typeof idToken!=='string'||!idToken)return fail('TRUSTED_AUTHENTICATION_REQUIRED');
  try{
   const user=await authenticate(idToken);
   if(!user||user.verified!==true||user.status!=='active'||user.role!=='co-owner'||
    !partnerSubjectIds.includes(user.subjectId))return fail('CO_OWNER_PERMISSION_REQUIRED');
   const snap=await readSnapshot();
   if(!snap||!Array.isArray(snap.headers)||snap.headers.length!==HEADERS.length||
    !HEADERS.every((h,i)=>snap.headers[i]===h)||!Array.isArray(snap.rows))
    return fail('LINK_SHEET_SCHEMA_INVALID');
   const matches=snap.rows.filter(r=>Array.isArray(r)&&r[0]===submission.submissionId);
   if(matches.length!==1)return fail(matches.length?'DUPLICATE_SUBMISSION_HISTORY':'REVIEW_ROW_NOT_FOUND');
   const row=matches[0];
   if(row.length>HEADERS.length)return fail('LINK_SHEET_SCHEMA_INVALID');
   if(row[6]!=='NEEDS_REVIEW'||row[2]||row[3])return fail('REVIEW_ROW_NOT_RESOLVABLE');
   const mapping=typeof inspectCrossFormMapping==='function'
    ?await inspectCrossFormMapping(submission.submissionId):null;
   if(!mapping||mapping.status!=='VERIFIED_FOR_READ_ONLY_PREFLIGHT'||
    mapping.paymentSubmissionId!==submission.submissionId||
    !valid(mapping.intakeSubmissionId)||!valid(mapping.applicationId)||!valid(mapping.contractId))
    return fail('EXPLICIT_CROSS_FORM_MAPPING_UNVERIFIED');
   const app=await loadApplication(submission.submissionId);
   const contract=app&&valid(app.applicationId)?await loadContract(app.applicationId):null;
   if(!app||app.source!=='TRUSTED_ERP'||app.status!=='APPROVED'||
    !valid(app.applicationId)||!valid(app.contractId)||
    app.sourceSubmissionId!==submission.submissionId||
    app.submissionMappingVerified!==true||
    app.intakeSubmissionId!==mapping.intakeSubmissionId||
    app.applicationId!==mapping.applicationId||app.contractId!==mapping.contractId||
    !contract||
    contract.source!=='TRUSTED_ERP'||contract.status!=='SIGNED'||
    !valid(contract.contractId)||contract.applicationId!==app.applicationId||
    contract.contractId!==app.contractId)return fail('ERP_APPLICATION_CONTRACT_UNVERIFIED');
   if(snap.rows.some(r=>Array.isArray(r)&&r!==row&&
    (r[2]===app.applicationId||r[3]===contract.contractId)))
    return fail('ERP_TARGET_ALREADY_LINKED');
   return Object.freeze({status:'READY_FOR_SEPARATE_CAS',submissionId:submission.submissionId,
    writes:0,paymentEligible:false});
  }catch(_){return fail('TRUSTED_READ_UNAVAILABLE');}
 }});
}
module.exports={createDevPaymentReviewPreflight};
