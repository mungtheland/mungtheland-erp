'use strict';
// Fixed DEV-only, read-only event-ledger inspection. An event recorded in a
// spreadsheet never constitutes independent bank/card settlement verification.
const {DEV_FORM_ID,DEV_SPREADSHEET_ID}=require('./tally-payment-link-preflight');
const SHEET_NAME='DEV_결제증빙_이벤트';
const RANGE="'DEV_결제증빙_이벤트'!A1:U1000";
const HEADERS=Object.freeze([
 'eventId','paymentRequestId','eventType','eventTimeServer','sourceEnvironment',
 'sourceFormId','sourceSubmissionId','applicationId','contractId',
 'catalogVersion','productId','paymentMethod','transactionReference',
 'referenceScope','confirmedAmountKRW','verifierFirebaseUid',
 'evidenceReference','reasonCode','previousEventId','idempotencyKey','recordStatus'
]);
const ID=/^[A-Za-z0-9._:-]{1,160}$/;
const blocked=reason=>Object.freeze({
 status:'BLOCKED',reason,verifiedSettlement:false,readOnly:true,
 paymentEligible:false,passIssuable:false,writes:0
});
function createDevPaymentEvidenceEventReadiness({sheets,spreadsheetId=DEV_SPREADSHEET_ID}={}){
 if(spreadsheetId!==DEV_SPREADSHEET_ID||
  typeof sheets?.spreadsheets?.values?.get!=='function')
  throw Error('DEV_SETTLEMENT_READ_PORT_NOT_CONFIGURED');
 return Object.freeze({async inspect(paymentSubmissionId){
  if(typeof paymentSubmissionId!=='string'||!ID.test(paymentSubmissionId))
   return blocked('DEV_PAYMENT_SUBMISSION_ID_INVALID');
  let response;
  try{
   response=await sheets.spreadsheets.values.get({
    spreadsheetId:DEV_SPREADSHEET_ID,range:RANGE
   });
  }catch(_){return blocked('DEV_SETTLEMENT_LEDGER_READ_UNAVAILABLE');}
  const values=response?.data?.values;
  if(!Array.isArray(values)||!Array.isArray(values[0])||
    values[0].length!==HEADERS.length||
    HEADERS.some((h,j)=>values[0][j]!==h)||values.length>1000||
    values.slice(1).some(r=>!Array.isArray(r)||r.length>HEADERS.length))
   return blocked('DEV_SETTLEMENT_LEDGER_SCHEMA_INVALID');
  const matches=values.slice(1).filter(r=>r[6]===paymentSubmissionId);
  if(matches.length===0)return blocked('DEV_SETTLEMENT_EVIDENCE_ABSENT');
  if(matches.length>1)return blocked('DEV_SETTLEMENT_EVENTS_RECONCILIATION_REQUIRED');
  const event=matches[0];
  if(event[4]!=='DEV'||event[5]!==DEV_FORM_ID||
    typeof event[0]!=='string'||!ID.test(event[0])||
    typeof event[1]!=='string'||!ID.test(event[1])||
    typeof event[7]!=='string'||!ID.test(event[7]))
   return blocked('DEV_SETTLEMENT_EVENT_PROVENANCE_UNVERIFIED');
  // Even a plausible event is self-reported to a spreadsheet. Never trust it
  // as independent verification or signal eligibility.
  return blocked('DEV_SETTLEMENT_EVENT_INDEPENDENT_PROOF_REQUIRED');
 }});
}
module.exports={SHEET_NAME,RANGE,HEADERS,createDevPaymentEvidenceEventReadiness};
