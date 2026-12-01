'use strict';
// Synthetic-only DEV original-package preflight. NEVER calls cloud storage,
// authorizes a real upload, approves a contract, or issues a pass.
// Trusted adapters are deliberately not implemented/wired in local-server.js.
const {createHash,timingSafeEqual}=require('node:crypto');
const {createDevContractTermsVersionRegistry}=require('./dev-contract-terms-version-registry');
const {MAX_BYTES}=require('./dev-contract-gcs-archive-store');
const PROJECT='mungtheland-guardian-test';
const SOURCE_SLUG='OQGrdk';
const ID=/^[A-Za-z0-9._:-]{1,160}$/;
const SHA=/^[a-f0-9]{64}$/;
const VERSION=/^[0-9]+\.[0-9]+$/;
const CONSENTS=Object.freeze(['contract','safety','disclosure','emergency','privacy']);
const FORMATS=Object.freeze(['image/png','image/jpeg','image/webp']);
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
function matches(expected,actual){
 return typeof expected==='string'&&SHA.test(expected)&&
  typeof actual==='string'&&SHA.test(actual)&&
  timingSafeEqual(Buffer.from(expected,'hex'),Buffer.from(actual,'hex'));
}
function validUtc(v){
 if(typeof v!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(v))return false;
 const t=Date.parse(v);
 return Number.isFinite(t)&&new Date(t).toISOString().slice(0,19)===v.slice(0,19);
}
function validConsentHashes(arr){
 return Array.isArray(arr)&&arr.length===CONSENTS.length&&
  arr.every((x,i)=>x&&x.key===CONSENTS[i]&&SHA.test(x.promptSha256||''));
}
function validSignature(bytes,mime){
 if(!Buffer.isBuffer(bytes)||bytes.length<12)return false;
 if(mime==='image/png')return bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
 if(mime==='image/jpeg')return bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
 if(mime==='image/webp')return bytes.subarray(0,4).toString('ascii')==='RIFF'&&
  bytes.subarray(8,12).toString('ascii')==='WEBP';
 return false;
}
const result=(reason,detail={})=>Object.freeze({
 status:'NEEDS_REVIEW',reason,environment:'DEV',readOnly:true,writes:0,
 archiveWriteAuthorized:false,contractSignedVerified:false,
 signerIdentityVerified:false,erpApproved:false,
 paymentEligible:false,passIssuable:false,...detail
});
function createDevContractArchivePreflight({submissionReader,approvedTermsReader,originalPackageReader}={}){
 if(submissionReader?.kind!=='DEV_TRUSTED_SUBMISSION_EVIDENCE_READ_ONLY'||
  typeof submissionReader.readVerifiedSubmission!=='function'||
  approvedTermsReader?.kind!=='DEV_APPROVED_TERMS_REGISTRY_READ_ONLY'||
  typeof approvedTermsReader.readApprovedPin!=='function'||
  typeof approvedTermsReader.readExactTermsBytes!=='function'||
  originalPackageReader?.kind!=='DEV_TRUSTED_ORIGINAL_PACKAGE_READ_ONLY'||
  typeof originalPackageReader.readOriginalPackageBytes!=='function')
  throw Error('DEV_ARCHIVE_PREFLIGHT_TRUSTED_READERS_REQUIRED');
 return Object.freeze({async inspect(intakeSubmissionId){
  if(typeof intakeSubmissionId!=='string'||!ID.test(intakeSubmissionId))
   return result('DEV_ARCHIVE_INTAKE_ID_INVALID');
  let evidence;
  try{evidence=await submissionReader.readVerifiedSubmission(intakeSubmissionId);}
  catch(_){return result('DEV_ARCHIVE_PROVIDER_EVIDENCE_READ_UNAVAILABLE');}
  if(!evidence)return result('DEV_ARCHIVE_PROVIDER_EVIDENCE_MISSING');
  if(evidence.projectId!==PROJECT||evidence.environment!=='DEV'||
    evidence.intakeSubmissionId!==intakeSubmissionId||
    evidence.sourceFormSlug!==SOURCE_SLUG||
    !ID.test(evidence.formRevisionId||'')||
    evidence.captureSource!=='VERIFIED_PROVIDER_INGESTION'||
    evidence.sourceRecordAuthenticated!==true||
    evidence.sourceRecordImmutable!==true||
    !validUtc(evidence.submittedAt)||!VERSION.test(evidence.displayedVersion||'')||
    !SHA.test(evidence.displayedTermsSha256||'')||
    !SHA.test(evidence.originalPackageSha256||'')||
    !SHA.test(evidence.signatureSha256||'')||
    !SHA.test(evidence.signerDeclarationSha256||'')||
    !validConsentHashes(evidence.consentPromptHashes))
   return result('DEV_ARCHIVE_PROVIDER_PROVENANCE_UNVERIFIED');

  // Pin snapshot is independently sourced, NOT from the Tally response.
  // Use one captured provider snapshot to avoid a TOCTOU second submission read.
  let pin;
  try{pin=await approvedTermsReader.readApprovedPin(evidence.displayedVersion);}
  catch(_){return result('DEV_ARCHIVE_TERMS_PIN_READ_UNAVAILABLE');}
  const termsRegistry=createDevContractTermsVersionRegistry({
   approvedTermsReader:{
    kind:'DEV_APPROVED_TERMS_REGISTRY_READ_ONLY',
    readApprovedPin:async()=>pin,
    readExactTermsBytes:version=>approvedTermsReader.readExactTermsBytes(version)
   },
   submissionEvidenceReader:{
    kind:'DEV_TRUSTED_SUBMISSION_EVIDENCE_READ_ONLY',
    readSubmissionTerms:async()=>evidence
   }
  });
  let terms;
  try{terms=await termsRegistry.inspectSubmission(intakeSubmissionId);}
  catch(_){return result('DEV_ARCHIVE_TERMS_NOT_VERIFIED');}
  if(terms.status!=='NEEDS_REVIEW'||terms.reason!=='DEV_TERMS_PIN_MATCH_ONLY'||
     terms.readOnly!==true||terms.writes!==0||
     terms.termsVersionPinned!==true||terms.termsDigestMatches!==true||
     terms.submissionTermsMatch!==true||terms.paymentEligible!==false)
   return result('DEV_ARCHIVE_TERMS_NOT_VERIFIED');
  if(!validConsentHashes(pin?.consentPromptHashes)||
     !pin.consentPromptHashes.every((x,i)=>
      matches(x.promptSha256,evidence.consentPromptHashes[i].promptSha256)))
   return result('DEV_ARCHIVE_APPROVED_CONSENTS_NOT_VERIFIED');

  let original;
  try{original=await originalPackageReader.readOriginalPackageBytes(
   intakeSubmissionId,{maxBytes:MAX_BYTES});}
  catch(_){return result('DEV_ARCHIVE_PACKAGE_READ_UNAVAILABLE');}
  if(!Buffer.isBuffer(original)||original.length<1||original.length>MAX_BYTES)
   return result('DEV_ARCHIVE_PACKAGE_BYTES_INVALID');
  if(!matches(evidence.originalPackageSha256,sha(original)))
   return result('DEV_ARCHIVE_PACKAGE_DIGEST_MISMATCH');
  let pkg;
  try{pkg=JSON.parse(original.toString('utf8'));}
  catch(_){return result('DEV_ARCHIVE_PACKAGE_SCHEMA_INVALID');}
  if(!pkg||Array.isArray(pkg)||typeof pkg!=='object'||
     pkg.schema!=='DEV_SIGNED_CONTRACT_PACKAGE_V1'||
     pkg.projectId!==PROJECT||pkg.environment!=='DEV'||
     pkg.intakeSubmissionId!==intakeSubmissionId||
     pkg.sourceFormSlug!==SOURCE_SLUG||
     pkg.formRevisionId!==evidence.formRevisionId||
     pkg.submittedAt!==evidence.submittedAt||
     pkg.displayedVersion!==evidence.displayedVersion||
     typeof pkg.exactDisplayedTerms!=='string'||
     Buffer.byteLength(pkg.exactDisplayedTerms,'utf8')>256*1024||
     !matches(evidence.displayedTermsSha256,
       sha(Buffer.from(pkg.exactDisplayedTerms,'utf8'))))
   return result('DEV_ARCHIVE_PACKAGE_TERMS_MISMATCH');
  if(typeof pkg.signerDeclaredName!=='string'||
     pkg.signerDeclaredName.trim().length===0||
     pkg.signerDeclaredName.length>120||
     !matches(evidence.signerDeclarationSha256,
       sha(Buffer.from(pkg.signerDeclaredName,'utf8'))))
   return result('DEV_ARCHIVE_SIGNER_DECLARATION_MISMATCH');
  if(!Array.isArray(pkg.consents)||pkg.consents.length!==CONSENTS.length||
     !pkg.consents.every((x,i)=>
       x&&x.key===CONSENTS[i]&&x.selected===true&&
       typeof x.exactPrompt==='string'&&
       matches(pin.consentPromptHashes[i].promptSha256,
         sha(Buffer.from(x.exactPrompt,'utf8')))))
   return result('DEV_ARCHIVE_PACKAGE_CONSENTS_MISMATCH');
  // Base64 must be canonical to exclude silently ignored input characters.
  if(typeof pkg.signatureBase64!=='string'||
     pkg.signatureBase64.length>3*1024*1024||
     !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(pkg.signatureBase64)||
     !FORMATS.includes(pkg.signatureMime))
   return result('DEV_ARCHIVE_PACKAGE_SIGNATURE_INVALID');
  const signature=Buffer.from(pkg.signatureBase64,'base64');
  if(!validSignature(signature,pkg.signatureMime)||
     !matches(evidence.signatureSha256,sha(signature)))
   return result('DEV_ARCHIVE_PACKAGE_SIGNATURE_MISMATCH');

  // This is a *read-only* rehearsal, not authority to call GCS createOnce.
  // The actual authenticated ingestion/retention/audit service is not wired.
  return result('DEV_ARCHIVE_PREFLIGHT_PLAN_ONLY',{
   status:'PLAN_ONLY',termsVersionPinned:true,
   termsDigestMatches:true,requiredConsentsMatch:true,
   signatureBytesMatch:true,sourceAuthenticated:true,
   packageByteLength:original.length
  });
 }});
}
module.exports={PROJECT,SOURCE_SLUG,CONSENTS,createDevContractArchivePreflight};
