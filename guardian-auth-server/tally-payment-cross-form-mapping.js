'use strict';
// Explicit DEV cross-form mapping reader. All data is supplied by an authenticated
// server-side ERP reader, never by the browser or by Tally respondent metadata.
// This module never creates/approves mappings and never writes to Sheets.
const ID=/^[A-Za-z0-9._:-]{1,160}$/;
const valid=x=>typeof x==='string'&&ID.test(x);
const fail=reason=>Object.freeze({status:'NEEDS_REVIEW',reason,writes:0,paymentEligible:false});
function createDevCrossFormMappingReader({readVerifiedMapping,readApprovedApplication,readSignedContract}={}){
 if([readVerifiedMapping,readApprovedApplication,readSignedContract].some(f=>typeof f!=='function'))
  throw new Error('AUTHENTICATED_ERP_READ_PORTS_REQUIRED');
 return Object.freeze({async inspect(paymentSubmissionId){
  if(!valid(paymentSubmissionId))return fail('PAYMENT_SUBMISSION_ID_INVALID');
  try{
   const mapping=await readVerifiedMapping(paymentSubmissionId);
   if(!mapping||mapping.source!=='TRUSTED_ERP'||mapping.environment!=='DEV'||
    mapping.status!=='VERIFIED'||mapping.paymentSubmissionId!==paymentSubmissionId||
    !valid(mapping.intakeSubmissionId)||!valid(mapping.applicationId)||
    !valid(mapping.contractId)||mapping.verifiedByServer!==true)
    return fail('EXPLICIT_CROSS_FORM_MAPPING_UNVERIFIED');
   const [app,contract]=await Promise.all([
    readApprovedApplication(mapping.applicationId),
    readSignedContract(mapping.contractId)
   ]);
   if(!app||app.source!=='TRUSTED_ERP'||app.status!=='APPROVED'||
    app.applicationId!==mapping.applicationId||
    app.intakeSubmissionId!==mapping.intakeSubmissionId||
    !contract||contract.source!=='TRUSTED_ERP'||contract.status!=='SIGNED'||
    contract.contractId!==mapping.contractId||
    contract.applicationId!==mapping.applicationId)
    return fail('ERP_APPLICATION_CONTRACT_UNVERIFIED');
   return Object.freeze({status:'VERIFIED_FOR_READ_ONLY_PREFLIGHT',
    paymentSubmissionId,intakeSubmissionId:mapping.intakeSubmissionId,
    applicationId:mapping.applicationId,contractId:mapping.contractId,
    writes:0,paymentEligible:false});
  }catch(_){return fail('TRUSTED_ERP_READ_UNAVAILABLE');}
 }});
}
module.exports={createDevCrossFormMappingReader};
