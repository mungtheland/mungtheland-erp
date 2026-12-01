'use strict';
// DEV-only, read-only payment confirmation DRY RUN.
// No Google Sheets write ports, payment provider calls or pass issuance hooks.
// A Tally "payment method" selection is never evidence that payment settled.
const {createPartnerPaymentConfirmationPlan}=require('./partner-payment-security');
const ID=/^[A-Za-z0-9._:-]{1,160}$/;
const valid=x=>typeof x==='string'&&ID.test(x);
const fail=reason=>Object.freeze({status:'BLOCKED',reason,writes:0,paymentEligible:false,passIssuable:false});
function createDevPaymentConfirmationDryRun(ports={}){
 const {authenticate,partnerSubjectIds,readLinkedPayments,loadTrustedApplication,
  loadSignedContract,loadVerifiedSettlement,loadPaymentHistory,now,decisionIdFactory,
  inspectEvidenceEvents}=ports;
 const configured=[authenticate,readLinkedPayments].every(x=>typeof x==='function')&&
  Array.isArray(partnerSubjectIds)&&partnerSubjectIds.length===2&&
  new Set(partnerSubjectIds).size===2&&partnerSubjectIds.every(valid);
 const evidenceConfigured=[loadTrustedApplication,loadSignedContract,
  loadVerifiedSettlement,loadPaymentHistory,now,decisionIdFactory]
  .every(x=>typeof x==='function');
 async function inspect(input={}){
  if(!configured)return fail('PREFLIGHT_NOT_CONFIGURED');
  if(!input||typeof input!=='object'||Array.isArray(input)||
    Object.keys(input).some(k=>!['paymentSubmissionId','idToken'].includes(k))||
    !valid(input.paymentSubmissionId))return fail('DEV_REQUEST_INVALID');
  if(typeof input.idToken!=='string'||!input.idToken)return fail('TRUSTED_AUTHENTICATION_REQUIRED');
  let principal;
  try{principal=await authenticate(input.idToken);}
  catch(_){return fail('TRUSTED_AUTHENTICATION_REQUIRED');}
  if(!principal||principal.verified!==true||principal.status!=='active'||
   principal.role!=='co-owner'||!partnerSubjectIds.includes(principal.subjectId))
   return fail('CO_OWNER_PERMISSION_REQUIRED');
  try{
   const snapshot=await readLinkedPayments();
   if(!snapshot||snapshot.environment!=='DEV'||snapshot.readOnly!==true||
    snapshot.writes!==0||!Array.isArray(snapshot.rows))return fail('DEV_LINK_SNAPSHOT_INVALID');
   const matched=snapshot.rows.filter(x=>x?.paymentSubmissionId===input.paymentSubmissionId);
   if(matched.length!==1)return fail('PAYMENT_SUBMISSION_NOT_UNIQUE');
   const linked=matched[0];
   if(linked.status!=='INTAKE_REFERENCE_FOUND'||linked.reason!=='VERIFIED_DEV_LINK'||
    linked.writes!==0||linked.paymentEligible!==false||!valid(linked.intakeSubmissionId))
    return fail('DEV_INTAKE_LINK_NOT_VERIFIED');
   // Check the fixed DEV evidence-event sheet only after authenticated linking.
   // A Sheets event is not independent proof of payment. Never use it as such.
   let eventReadiness=null;
   if(typeof inspectEvidenceEvents==='function'){
    eventReadiness=await inspectEvidenceEvents(input.paymentSubmissionId);
    if(!eventReadiness||eventReadiness.status!=='BLOCKED'||
       eventReadiness.verifiedSettlement!==false||
       eventReadiness.paymentEligible!==false||eventReadiness.passIssuable!==false||
       eventReadiness.readOnly!==true||eventReadiness.writes!==0||
       typeof eventReadiness.reason!=='string')
      return fail('DEV_SETTLEMENT_EVENT_READ_INVALID');
    if(eventReadiness.reason!=='DEV_SETTLEMENT_EVENT_INDEPENDENT_PROOF_REQUIRED')
      return fail(eventReadiness.reason);
   }
   if(!evidenceConfigured){
    return fail(eventReadiness?
      'DEV_SETTLEMENT_EVENT_INDEPENDENT_PROOF_REQUIRED':
      'TRUSTED_ERP_EVIDENCE_PORTS_REQUIRED');
   }
   // All ERP IDs and settlement references come from server-owned authenticated
   // readers, NOT a browser request, Tally contents, or name/phone matching.
   const app=await loadTrustedApplication(input.paymentSubmissionId);
   if(!app||app.source!=='TRUSTED_ERP'||app.status!=='CONTRACTED'||
    app.paymentSubmissionId!==input.paymentSubmissionId||
    app.intakeSubmissionId!==linked.intakeSubmissionId||
    !valid(app.applicationId)||!valid(app.contractId)||!valid(app.passId)||
    !valid(app.requestId)||app.requestId.length<8||
    !Number.isSafeInteger(app.approvedAmount)||app.approvedAmount<=0)
    return fail('TRUSTED_ERP_APPROVAL_REQUIRED');
   const contract=await loadSignedContract(app.applicationId);
   if(!contract||contract.source!=='TRUSTED_ERP'||contract.status!=='SIGNED'||
    contract.applicationId!==app.applicationId||
    contract.contractId!==app.contractId||
    contract.intakeSubmissionId!==linked.intakeSubmissionId)
    return fail('SIGNED_CONTRACT_REQUIRED');
   const settlement=await loadVerifiedSettlement(app.applicationId);
   if(!settlement||settlement.source!=='TRUSTED_SETTLEMENT_PROOF'||
    settlement.status!=='VERIFIED'||settlement.verifiedByServer!==true||
    settlement.applicationId!==app.applicationId||
    !valid(settlement.receiptId)||!valid(settlement.verificationReference)||
    !['BANK_TRANSFER','CARD_TERMINAL'].includes(settlement.paymentMethod)||
    !Number.isSafeInteger(settlement.amount)||settlement.amount!==app.approvedAmount||
    typeof settlement.providerReference!=='string')
    return fail('INDEPENDENT_SETTLEMENT_VERIFICATION_REQUIRED');
   const history=await loadPaymentHistory(app.applicationId);
   if(!history||history.source!=='TRUSTED_PAYMENT_LEDGER'||
    history.completeness!=='COMPLETE'||history.applicationId!==app.applicationId||
    !Array.isArray(history.events))return fail('COMPLETE_PAYMENT_HISTORY_REQUIRED');
   const request={
    requestId:app.requestId,applicationId:app.applicationId,
    passId:app.passId,paymentMethod:settlement.paymentMethod,
    providerReference:settlement.providerReference,amount:settlement.amount
   };
   const plan=createPartnerPaymentConfirmationPlan({
    authenticatedPrincipal:principal,partnerSubjectIds,request,
    application:{applicationId:app.applicationId,status:app.status,
     approvedAmount:app.approvedAmount},
    existingEvidence:history.events,now,decisionIdFactory
   });
   if(plan.status==='REPLAY')return fail('PREVIOUS_CONFIRMATION_REQUIRES_RECONCILIATION');
   if(plan.status!=='PLAN_ONLY'||plan.writes!==0)
    return fail(plan.reason||'PAYMENT_POLICY_BLOCKED');
   return Object.freeze({status:'PLAN_ONLY',reason:'TRUSTED_EVIDENCE_PREFLIGHT_ONLY',
    paymentSubmissionId:input.paymentSubmissionId,
    intakeSubmissionId:linked.intakeSubmissionId,
    applicationId:app.applicationId,approvedAmount:app.approvedAmount,
    paymentMethod:settlement.paymentMethod,writes:0,
    paymentEligible:false,passIssuable:false,approvalPerformed:false});
  }catch(_){return fail('TRUSTED_READ_UNAVAILABLE');}
 }
 return Object.freeze({inspect});
}
module.exports={createDevPaymentConfirmationDryRun};
