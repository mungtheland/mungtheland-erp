'use strict';
// DEV-only opaque linkage tokens. Storage, authentication and cryptographic
// randomness are injected by the trusted server, never by Tally or a browser.
const ID=/^[A-Za-z0-9._:-]{1,160}$/;
const valid=x=>typeof x==='string'&&ID.test(x);
const fail=reason=>Object.freeze({status:'NEEDS_REVIEW',reason,paymentEligible:false,writes:0});
function createDevIntakeLinkService({generateToken,storeTokenOnce,lookupToken,authenticate,allowedSubjectIds,verifyIntakeSubmission}={}){
 if([generateToken,storeTokenOnce,lookupToken,authenticate,verifyIntakeSubmission].some(f=>typeof f!=='function')||
  !Array.isArray(allowedSubjectIds)||allowedSubjectIds.length!==2||
  new Set(allowedSubjectIds).size!==2||allowedSubjectIds.some(x=>!valid(x)))
  throw Error('TRUSTED_DEV_LINK_PORTS_REQUIRED');
 async function authorize(idToken){
  if(typeof idToken!=='string'||!idToken)return false;
  const user=await authenticate(idToken);
  return user?.verified===true&&user.status==='active'&&user.role==='co-owner'&&
   allowedSubjectIds.includes(user.subjectId);
 }
 return Object.freeze({
  async issue({intakeSubmissionId,idToken}={}){
   if(!valid(intakeSubmissionId))return fail('INTAKE_ID_INVALID');
   try{
    if(!await authorize(idToken))return fail('CO_OWNER_PERMISSION_REQUIRED');
    if(await verifyIntakeSubmission(intakeSubmissionId)!==true)return fail('INTAKE_SUBMISSION_UNVERIFIED');
    const token=await generateToken(); // cryptographically random, >=128 bits, opaque
    if(typeof token!=='string'||!/^[A-Za-z0-9_-]{22,128}$/.test(token))
     return fail('TOKEN_GENERATOR_UNTRUSTED');
    const stored=await storeTokenOnce({token,intakeSubmissionId,environment:'DEV'});
    if(stored!==true)return fail('TOKEN_PERSISTENCE_UNCONFIRMED');
    return Object.freeze({status:'LINK_TOKEN_ISSUED',token,intakeSubmissionId,
     paymentEligible:false,writes:1});
   }catch(_){return fail('TOKEN_ISSUANCE_UNAVAILABLE');}
  },
  async inspect({token,idToken}={}){
   if(typeof token!=='string'||!/^[A-Za-z0-9_-]{22,128}$/.test(token))
    return fail('LINK_TOKEN_INVALID');
   try{
    if(!await authorize(idToken))return fail('CO_OWNER_PERMISSION_REQUIRED');
    const record=await lookupToken(token);
    if(!record||record.environment!=='DEV'||record.token!==token||
     !valid(record.intakeSubmissionId)||record.revoked===true)
     return fail('LINK_TOKEN_UNVERIFIED');
    return Object.freeze({status:'INTAKE_REFERENCE_FOUND',
     intakeSubmissionId:record.intakeSubmissionId,writes:0,paymentEligible:false});
   }catch(_){return fail('TOKEN_LOOKUP_UNAVAILABLE');}
  }
 });
}
module.exports={createDevIntakeLinkService};
