'use strict';
const ID=/^[A-Za-z0-9._:-]{1,160}$/;
const valid=x=>typeof x==='string'&&ID.test(x);
/**
 * Strict read-only adapter. A legacy intake ledger's applicationId alone is
 * insufficient: both trusted submission mapping and signed contract are required.
 * The injected functions must be server-side authenticated ERP readers.
 */
function createVerifiedPaymentErpReaders({findByPaymentSubmission,findSignedContract}={}){
 if(typeof findByPaymentSubmission!=='function'||typeof findSignedContract!=='function')
  throw new Error('TRUSTED_ERP_READERS_REQUIRED');
 return Object.freeze({
  async loadApplication(submissionId){
   if(!valid(submissionId))return null;
   const result=await findByPaymentSubmission(submissionId);
   if(!result||result.source!=='TRUSTED_ERP'||result.status!=='APPROVED'||
    result.sourceSubmissionId!==submissionId||result.submissionMappingVerified!==true||
    !valid(result.applicationId)||!valid(result.contractId)||
    !valid(result.intakeSubmissionId))return null;
   return Object.freeze({source:'TRUSTED_ERP',status:'APPROVED',
    applicationId:result.applicationId,contractId:result.contractId,
    intakeSubmissionId:result.intakeSubmissionId,
    sourceSubmissionId:submissionId,submissionMappingVerified:true});
  },
  async loadContract(applicationId){
   if(!valid(applicationId))return null;
   const result=await findSignedContract(applicationId);
   if(!result||result.source!=='TRUSTED_ERP'||result.status!=='SIGNED'||
    result.applicationId!==applicationId||!valid(result.contractId))return null;
   return Object.freeze({source:'TRUSTED_ERP',status:'SIGNED',
    applicationId,contractId:result.contractId});
  }
 });
}
module.exports={createVerifiedPaymentErpReaders};
