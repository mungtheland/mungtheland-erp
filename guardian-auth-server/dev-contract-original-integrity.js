'use strict';
// DEV-only evidence-preservation integrity rehearsal (no network, DB or write ports).
// A matching hash proves byte consistency, NOT the signer's identity,
// the legal validity of an agreement, or admission/settlement approval.
const {createHash,timingSafeEqual}=require('node:crypto');
const PROJECT='mungtheland-guardian-test';
const MAX_ORIGINAL_BYTES=5*1024*1024; // 5 MiB cap for future trusted archive reader
const ID=/^[A-Za-z0-9._:-]{1,160}$/;
const SHA=/^[a-f0-9]{64}$/;
const fail=reason=>Object.freeze({
 status:'NEEDS_REVIEW',reason,environment:'DEV',readOnly:true,writes:0,
 bytesMatch:false,contractVersionPinned:false,
 signerIdentityVerified:false,contractSignedVerified:false,
 erpApproved:false,paymentEligible:false,passIssuable:false
});
const digest=buf=>createHash('sha256').update(buf).digest();
const eqDigest=(bytes,expected)=>{
 if(!Buffer.isBuffer(bytes)||!SHA.test(expected||''))return false;
 return timingSafeEqual(digest(bytes),Buffer.from(expected,'hex'));
};
const iso=x=>typeof x==='string'&&
 /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(x)&&
 Number.isFinite(Date.parse(x));
function createDevContractOriginalIntegrityCheck({archiveReader,termsRegistry}={}){
 if(archiveReader?.kind!=='DEV_TRUSTED_ARCHIVE_READ_ONLY'||
  termsRegistry?.kind!=='DEV_APPROVED_TERMS_REGISTRY_READ_ONLY'||
  typeof archiveReader.readManifest!=='function'||
  typeof archiveReader.readOriginalBytes!=='function'||
  typeof termsRegistry.readApprovedPin!=='function')
  throw Error('DEV_CONTRACT_ORIGINAL_TRUSTED_READERS_REQUIRED');
 return Object.freeze({async inspect(intakeSubmissionId){
  if(typeof intakeSubmissionId!=='string'||!ID.test(intakeSubmissionId))
   return fail('DEV_INTAKE_SUBMISSION_ID_INVALID');
  let manifest;
  try{manifest=await archiveReader.readManifest(intakeSubmissionId);}
  catch(_){return fail('DEV_CONTRACT_ARCHIVE_READ_UNAVAILABLE');}
  if(!manifest)return fail('DEV_CONTRACT_ARCHIVE_MISSING');
  // All fields come only from a server-owned archive, never client/Tally query.
  if(manifest.projectId!==PROJECT||manifest.environment!=='DEV'||
   manifest.intakeSubmissionId!==intakeSubmissionId||
   manifest.captureSource!=='VERIFIED_INGESTION'||
   manifest.objectType!=='SIGNED_CONTRACT_PACKAGE'||
   manifest.preservationState!=='PRESERVED_IMMUTABLE'||
   !ID.test(manifest.archiveId||'')||!ID.test(manifest.contractId||'')||
   typeof manifest.version!=='string'||!/^[0-9]+\.[0-9]+$/.test(manifest.version)||
   typeof manifest.effectiveDate!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(manifest.effectiveDate)||
   !iso(manifest.capturedAt)||!SHA.test(manifest.originalSha256||'')||
   !SHA.test(manifest.termsSha256||''))
   return fail('DEV_CONTRACT_ARCHIVE_PROVENANCE_UNVERIFIED');
  let pin;
  try{pin=await termsRegistry.readApprovedPin(manifest.version);}
  catch(_){return fail('DEV_CONTRACT_TERMS_REGISTRY_UNAVAILABLE');}
  if(!pin||pin.projectId!==PROJECT||pin.environment!=='DEV'||
   pin.version!==manifest.version||pin.effectiveDate!==manifest.effectiveDate||
   pin.status!=='APPROVED_PINNED'||!SHA.test(pin.termsSha256||'')||
   !timingSafeEqual(Buffer.from(pin.termsSha256,'hex'),Buffer.from(manifest.termsSha256,'hex')))
   return fail('DEV_CONTRACT_TERMS_VERSION_NOT_PINNED');
  let original;
  try{original=await archiveReader.readOriginalBytes(manifest.archiveId,{maxBytes:MAX_ORIGINAL_BYTES});}
  catch(_){return fail('DEV_CONTRACT_ARCHIVE_OBJECT_UNAVAILABLE');}
  if(!Buffer.isBuffer(original)||original.length===0||original.length>MAX_ORIGINAL_BYTES)
   return fail('DEV_CONTRACT_ORIGINAL_BYTES_INVALID');
  if(!eqDigest(original,manifest.originalSha256))
   return fail('DEV_CONTRACT_ORIGINAL_DIGEST_MISMATCH');
  // Matching original bytes and a pinned terms hash are only archival
  // integrity checks. Signer identity and actual acceptance remain unverified.
  return Object.freeze({
   status:'NEEDS_REVIEW',reason:'DEV_CONTRACT_IDENTITY_AND_ACCEPTANCE_UNVERIFIED',
   environment:'DEV',readOnly:true,writes:0,
   bytesMatch:true,contractVersionPinned:true,
   signerIdentityVerified:false,contractSignedVerified:false,
   erpApproved:false,paymentEligible:false,passIssuable:false
  });
 }});
}
module.exports={PROJECT,MAX_ORIGINAL_BYTES,createDevContractOriginalIntegrityCheck};
