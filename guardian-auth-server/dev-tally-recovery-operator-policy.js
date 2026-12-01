'use strict';
// DEV-only human decision aid for the read-only GCS + Firestore recovery audit.
// No repair execution, retries, HTTP response, storage mutations or approvals.
// The audit input is not a replacement for authenticated submission evidence.
const RULES=Object.freeze({
 DEV_RECOVERY_RECEIPT_AND_LEDGER_CONSISTENT_AUDIT_ONLY:Object.freeze({
  disposition:'AUDIT_CONSISTENT_ONLY',severity:'INFO',
  operatorAction:'RETAIN_READ_ONLY_AUDIT_RESULT',source:true,receipt:true,ledger:true
 }),
 DEV_RECOVERY_RECEIPT_ONLY_REDELIVERY_REQUIRED:Object.freeze({
  disposition:'MANUAL_RECOVERY_REVIEW',severity:'WARNING',
  operatorAction:'VERIFY_PROVIDER_REDELIVERY_AND_LEDGER_HISTORY',source:true,receipt:true,ledger:false
 }),
 DEV_RECOVERY_LEDGER_WITHOUT_VERIFIED_RECEIPT:Object.freeze({
  disposition:'MANUAL_INTEGRITY_REVIEW',severity:'CRITICAL',
  operatorAction:'INVESTIGATE_MISSING_OR_CORRUPT_RECEIPT',source:true,receipt:false,ledger:true
 }),
 DEV_RECOVERY_BOTH_NOT_VERIFIED:Object.freeze({
  disposition:'MANUAL_SOURCE_REVIEW',severity:'CRITICAL',
  operatorAction:'REACQUIRE_AUTHENTICATED_PROVIDER_SOURCE',source:true,receipt:false,ledger:false
 }),
 DEV_RECOVERY_PARTIAL_LEDGER_REQUIRES_REVIEW:Object.freeze({
  disposition:'MANUAL_INTEGRITY_REVIEW',severity:'CRITICAL',
  operatorAction:'INVESTIGATE_ATOMIC_LEDGER_INCONSISTENCY',source:true,receipt:true,ledger:false
 }),
 DEV_RECOVERY_PARTIAL_LEDGER_AND_RECEIPT_UNVERIFIED:Object.freeze({
  disposition:'MANUAL_INTEGRITY_REVIEW',severity:'CRITICAL',
  operatorAction:'INVESTIGATE_PARTIAL_LEDGER_AND_RECEIPT',source:true,receipt:false,ledger:false
 }),
 DEV_RECOVERY_LEDGER_CONFLICT_REQUIRES_REVIEW:Object.freeze({
  disposition:'SECURITY_INVESTIGATION',severity:'CRITICAL',
  operatorAction:'INVESTIGATE_SIGNED_PAYLOAD_OR_LEDGER_TAMPERING',source:true,receipt:true,ledger:false
 }),
 DEV_RECOVERY_LEDGER_CONFLICT_AND_RECEIPT_UNVERIFIED:Object.freeze({
  disposition:'SECURITY_INVESTIGATION',severity:'CRITICAL',
  operatorAction:'ISOLATE_CONFLICT_AND_RECONCILE_INDEPENDENTLY',source:true,receipt:false,ledger:false
 }),
 DEV_RECOVERY_LEDGER_READ_UNAVAILABLE:Object.freeze({
  disposition:'READ_ONLY_RECHECK_REQUIRED',severity:'WARNING',
  operatorAction:'RECHECK_FIRESTORE_ACCESS_READ_ONLY',source:true,receipt:null,ledger:false
 }),
 DEV_RECOVERY_SOURCE_NOT_AUTHENTICATED:Object.freeze({
  disposition:'REJECT_UNAUTHENTICATED_DELIVERY',severity:'CRITICAL',
  operatorAction:'VERIFY_TALLY_SIGNATURE_AND_FORM_CONFIGURATION',source:false,receipt:false,ledger:false
 })
});
function output(disposition,severity,operatorAction,diagnosticRecognized=false){
 return Object.freeze({
  status:'NEEDS_REVIEW',environment:'DEV',readOnly:true,writes:0,
  disposition,severity,operatorAction,diagnosticRecognized,
  manualApprovalRequired:true,mayPerformReadOnlyRecheck:
   disposition==='READ_ONLY_RECHECK_REQUIRED',
  autoRepairAllowed:false,automaticRedeliveryAllowed:false,
  ackAllowed:false,contractSignedVerified:false,
  erpApproved:false,paymentEligible:false,passIssuable:false
 });
}
const untrusted=()=>output('UNVERIFIED_DIAGNOSTIC','CRITICAL',
 'RECONFIRM_SIGNED_SOURCE_AND_RECOVERY_AUDIT');
function evaluateDevTallyRecoveryDisposition(audit){
 if(!audit||typeof audit!=='object'||Array.isArray(audit)||
    audit.environment!=='DEV'||audit.status!=='NEEDS_REVIEW'||
    audit.readOnly!==true||audit.writes!==0||
    audit.ackAllowed!==false||audit.automaticReplayAllowed!==false||
    audit.contractSignedVerified!==false||audit.erpApproved!==false||
    audit.paymentEligible!==false||audit.passIssuable!==false||
    audit.originalSignedContractArchived!==false||
    audit.submissionTermsCaptured!==false)return untrusted();
 const rule=Object.hasOwn(RULES,audit.reason)?RULES[audit.reason]:null;
 if(!rule)return untrusted();
 if(audit.sourceAuthenticated!==rule.source||
    audit.ledgerPairVerified!==rule.ledger||
    (rule.receipt!==null&&audit.receiptVerified!==rule.receipt)||
    (rule.receipt===null&&typeof audit.receiptVerified!=='boolean'))
  return untrusted();
 return output(rule.disposition,rule.severity,rule.operatorAction,true);
}
module.exports={RULES,evaluateDevTallyRecoveryDisposition};
