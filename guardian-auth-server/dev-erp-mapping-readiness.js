'use strict';
// Strictly read-only DEV ERP link-table readiness check.
// A LINKED row is NOT proof of ERP approval, signed terms or settled payment.
const {DEV_SPREADSHEET_ID}=require('./tally-payment-link-preflight');
const {SHEET_NAME,HEADERS}=require('./tally-payment-link-writer');
const RANGE="'DEV_ID_연결검토'!A1:I1000";
const ID=/^[A-Za-z0-9._:-]{1,160}$/;
const blocked=(reason,paymentSubmissionId)=>Object.freeze({
 status:'BLOCKED',reason,
 paymentSubmissionId:typeof paymentSubmissionId==='string'&&ID.test(paymentSubmissionId)?paymentSubmissionId:null,
 readOnly:true,erpApproved:false,signedContractVerified:false,
 paymentEligible:false,passIssuable:false,writes:0
});
function createDevErpMappingReadiness({sheets,spreadsheetId=DEV_SPREADSHEET_ID}={}){
 if(spreadsheetId!==DEV_SPREADSHEET_ID||
    typeof sheets?.spreadsheets?.values?.get!=='function')
  throw Error('DEV_ERP_MAPPING_READER_NOT_CONFIGURED');
 return Object.freeze({async inspect(paymentSubmissionId){
  if(typeof paymentSubmissionId!=='string'||!ID.test(paymentSubmissionId))
   return blocked('DEV_PAYMENT_SUBMISSION_ID_INVALID');
  let values;
  try{
   const response=await sheets.spreadsheets.values.get({
    spreadsheetId:DEV_SPREADSHEET_ID,range:RANGE
   });
   values=response?.data?.values;
  }catch(_){return blocked('DEV_ERP_MAPPING_READ_UNAVAILABLE',paymentSubmissionId);}
  if(!Array.isArray(values)||values.length<1||values.length>1000||
   !Array.isArray(values[0])||values[0].length!==HEADERS.length||
   HEADERS.some((header,j)=>values[0][j]!==header)||
   values.slice(1).some(row=>!Array.isArray(row)||row.length>HEADERS.length))
   return blocked('DEV_ERP_MAPPING_SCHEMA_INVALID',paymentSubmissionId);
  const matches=values.slice(1).filter(row=>row[0]===paymentSubmissionId);
  if(matches.length===0)return blocked('DEV_ERP_MAPPING_ROW_ABSENT',paymentSubmissionId);
  if(matches.length!==1)return blocked('DEV_ERP_MAPPING_DUPLICATE',paymentSubmissionId);
  const row=matches[0];
  if(row[6]==='NEEDS_REVIEW')
   return blocked('DEV_ERP_MAPPING_REQUIRES_REVIEW',paymentSubmissionId);
  if(row[6]!=='LINKED')
   return blocked('DEV_ERP_MAPPING_STATUS_UNVERIFIED',paymentSubmissionId);
  if(!ID.test(row[2]||'')||!ID.test(row[3]||''))
   return blocked('DEV_ERP_MAPPING_INCOMPLETE',paymentSubmissionId);
  // Sheets identifiers can at most direct a separately authenticated ERP reader.
  // They never imply APPROVED ERP status or SIGNED contract.
  return blocked('TRUSTED_ERP_APPROVAL_AND_CONTRACT_REQUIRED',paymentSubmissionId);
 }});
}
module.exports={RANGE,createDevErpMappingReadiness};
