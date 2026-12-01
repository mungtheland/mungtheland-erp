'use strict';
// DEV diagnostic only: a public form observation is NOT a historic
// accepted-contract record. Never turns a link, digest, or version into approval.
const VERSION=/^\d+\.\d+$/;
function isoDate(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
 const d=new Date(value+'T00:00:00.000Z');
 return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===value;
}
const blocked=(reason,extra={})=>Object.freeze({
 environment:'DEV',status:'NEEDS_REVIEW',reason,
 readOnly:true,writes:0,contractVersionVerified:false,
 contractSignedVerified:false,signerIdentityVerified:false,
 erpApproved:false,paymentEligible:false,passIssuable:false,...extra
});
function assessDevContractVersionObservation({
 environment,observedFormVersion,codeContractVersion,
 observedFormEffectiveDate,submissionDate
}={}){
 if(environment!=='DEV'||!VERSION.test(observedFormVersion||'')||
   !VERSION.test(codeContractVersion||'')||
   !isoDate(observedFormEffectiveDate)||!isoDate(submissionDate))
  return blocked('DEV_CONTRACT_VERSION_AUDIT_INPUT_INVALID');
 // The public form may have changed since the recorded submission.
 const matches=observedFormVersion===codeContractVersion;
 const predates=submissionDate<observedFormEffectiveDate;
 const summary={publicFormCodeVersionMatch:matches,
  submissionPredatesObservedEffectiveDate:predates};
 if(!matches)return blocked('DEV_PUBLIC_FORM_CODE_VERSION_DRIFT',summary);
 if(predates)return blocked('DEV_SUBMISSION_PREDATES_OBSERVED_EFFECTIVE_DATE',summary);
 return blocked('DEV_PUBLIC_FORM_OBSERVATION_NOT_SUBMISSION_PROOF',summary);
}
module.exports={assessDevContractVersionObservation};
