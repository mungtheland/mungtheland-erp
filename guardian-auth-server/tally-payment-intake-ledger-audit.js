'use strict';
// A safe read-only endpoint boundary: authenticate the operator before reading
// the fixed DEV intake ledger. It never returns payment approval.
const {inspectDevIntakeLedger}=require('./tally-payment-intake-ledger-reader');
const fail=reason=>Object.freeze({status:'NEEDS_REVIEW',reason,writes:0,paymentEligible:false});
function createDevIntakeLedgerAudit({authenticate,allowedSubjectIds,readSnapshot}={}){
 if(typeof authenticate!=='function'||typeof readSnapshot!=='function'||
  !Array.isArray(allowedSubjectIds)||allowedSubjectIds.length!==2||
  new Set(allowedSubjectIds).size!==2||allowedSubjectIds.some(x=>typeof x!=='string'||!x))
  throw Error('DEV_LEDGER_AUDIT_NOT_CONFIGURED');
 return Object.freeze({async inspect({paymentSubmissionId,idToken}={}){
  if(typeof idToken!=='string'||!idToken)return fail('TRUSTED_AUTHENTICATION_REQUIRED');
  try{
   const user=await authenticate(idToken);
   if(user?.verified!==true||user.status!=='active'||user.role!=='co-owner'||
    !allowedSubjectIds.includes(user.subjectId))return fail('CO_OWNER_PERMISSION_REQUIRED');
   const snapshot=await readSnapshot();
   return inspectDevIntakeLedger({...snapshot,paymentSubmissionId});
  }catch(_){return fail('DEV_LEDGER_READ_UNAVAILABLE');}
 }});
}
module.exports={createDevIntakeLedgerAudit};
