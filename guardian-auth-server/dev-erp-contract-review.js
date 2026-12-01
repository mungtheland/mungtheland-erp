'use strict';
// DEV-only per-payment ERP + intake contract source inventory.
// Input is a payment submission ID ONLY. Intake ID comes from a server-verified
// local issuance token, never from request query params or guardian name/phone.
const ID=/^[A-Za-z0-9._:-]{1,160}$/;
const ERP_REASONS=new Set([
 'DEV_PAYMENT_SUBMISSION_ID_INVALID','DEV_ERP_MAPPING_READ_UNAVAILABLE',
 'DEV_ERP_MAPPING_SCHEMA_INVALID','DEV_ERP_MAPPING_ROW_ABSENT',
 'DEV_ERP_MAPPING_DUPLICATE','DEV_ERP_MAPPING_REQUIRES_REVIEW',
 'DEV_ERP_MAPPING_STATUS_UNVERIFIED','DEV_ERP_MAPPING_INCOMPLETE',
 'TRUSTED_ERP_APPROVAL_AND_CONTRACT_REQUIRED'
]);
const CONTRACT_REASONS=new Set([
 'DEV_INTAKE_SUBMISSION_ID_INVALID','DEV_CONTRACT_SOURCE_READ_UNAVAILABLE',
 'DEV_CONTRACT_SOURCE_SCHEMA_INVALID','DEV_CONTRACT_SOURCE_ROW_ABSENT',
 'DEV_CONTRACT_SOURCE_DUPLICATE','DEV_CONTRACT_CONSENT_SELECTIONS_MISSING',
 'DEV_CONTRACT_SIGNATURE_REFERENCE_MISSING','DEV_CONTRACT_SIGNER_MISMATCH',
 'DEV_CONTRACT_ORIGINAL_AND_VERSION_UNVERIFIED'
]);
function fail(reason){
 return Object.freeze({status:'NEEDS_REVIEW',reason,environment:'DEV',
  readOnly:true,erpApproved:false,contractSignedVerified:false,
  paymentEligible:false,passIssuable:false,writes:0});
}
function createDevErpContractReview({reviewService,erpMappingReader,intakeContractReader}={}){
 if(typeof reviewService?.list!=='function'||
  typeof erpMappingReader?.inspect!=='function'||
  typeof intakeContractReader?.inspect!=='function')
  throw Error('DEV_ERP_CONTRACT_REVIEW_NOT_CONFIGURED');
 return Object.freeze({async inspect(paymentSubmissionId){
  if(typeof paymentSubmissionId!=='string'||!ID.test(paymentSubmissionId))
   return fail('DEV_PAYMENT_SUBMISSION_ID_INVALID');
  try{
   const snapshot=await reviewService.list();
   if(snapshot?.environment!=='DEV'||snapshot.readOnly!==true||
    snapshot.writes!==0||!Array.isArray(snapshot.rows))
    return fail('DEV_LINKED_PAYMENT_SOURCE_INVALID');
   const matches=snapshot.rows.filter(r=>r?.paymentSubmissionId===paymentSubmissionId);
   if(matches.length!==1)return fail('DEV_PAYMENT_SUBMISSION_NOT_UNIQUE');
   const linked=matches[0];
   if(linked.status!=='INTAKE_REFERENCE_FOUND'||linked.reason!=='VERIFIED_DEV_LINK'||
    !ID.test(linked.intakeSubmissionId||'')||linked.writes!==0||linked.paymentEligible!==false)
    return fail('DEV_INTAKE_REFERENCE_NOT_VERIFIED');
   const [mapping,contract]=await Promise.all([
    erpMappingReader.inspect(paymentSubmissionId),
    intakeContractReader.inspect(linked.intakeSubmissionId)
   ]);
   if(mapping?.status!=='BLOCKED'||mapping.readOnly!==true||mapping.writes!==0||
    mapping.erpApproved!==false||mapping.signedContractVerified!==false||
    mapping.paymentEligible!==false||mapping.passIssuable!==false||
    mapping.paymentSubmissionId!==paymentSubmissionId||
    !ERP_REASONS.has(mapping.reason)||
    contract?.status!=='NEEDS_REVIEW'||contract.environment!=='DEV'||
    contract.readOnly!==true||contract.writes!==0||
    contract.erpApproved!==false||contract.contractSignedVerified!==false||
    contract.paymentEligible!==false||contract.passIssuable!==false||
    !CONTRACT_REASONS.has(contract.reason))
    return fail('DEV_ERP_CONTRACT_SOURCES_UNTRUSTED');
   // Keep source material, URLs, PII and original records out of API responses.
   const evidenceSummary={
    sourceRequiredConsentsPresent:
      Number.isInteger(contract.requiredConsentSelectionsPresent)&&
      contract.requiredConsentSelectionsPresent>=0&&contract.requiredConsentSelectionsPresent<=5
       ?contract.requiredConsentSelectionsPresent:null,
    sourceSignatureHttps:contract.signatureReferenceHttps===true,
    sourceSignerNameMatches:contract.signerMatchesGuardian===true,
    contractVersionVerified:false,originalSignaturePreservedVerified:false
   };
   return Object.freeze({status:'NEEDS_REVIEW',
    reason:'DEV_ERP_AND_CONTRACT_VERIFICATION_PENDING',
    environment:'DEV',paymentSubmissionId,
    erpMappingReason:mapping.reason,
    contractSourceReason:contract.reason,...evidenceSummary,
    erpApproved:false,contractSignedVerified:false,
    paymentEligible:false,passIssuable:false,readOnly:true,writes:0
   });
  }catch(_){return fail('DEV_ERP_CONTRACT_TRUSTED_READ_UNAVAILABLE');}
 }});
}
module.exports={createDevErpContractReview};
