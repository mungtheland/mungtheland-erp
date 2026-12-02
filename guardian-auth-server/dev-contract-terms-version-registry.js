'use strict';
// DEV-only, read-only contract-version registry rehearsal.
// The public Tally form and code fixtures are *not* approved version pins.
// No live provider/archive adapters, no writes, and never authorizes a contract.
const {createHash,timingSafeEqual}=require('node:crypto');
const PROJECT='mungtheland-guardian-test';
const ID=/^[A-Za-z0-9._:-]{1,160}$/;
const VERSION=/^[0-9]+\.[0-9]+$/;
const SHA=/^[a-f0-9]{64}$/;
const MAX_TERMS_BYTES=256*1024;
const seoulCalendar=new Intl.DateTimeFormat('en-CA',{
 timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'
});
function seoulDay(timestamp){
 const parts=Object.fromEntries(seoulCalendar.formatToParts(timestamp)
  .map(({type,value})=>[type,value]));
 return `${parts.year}-${parts.month}-${parts.day}`;
}
const KNOWN_VERSIONS=Object.freeze([
 Object.freeze({version:'1.0',origin:'DEV_PUBLIC_TALLY_OBSERVED',
  displayedEffectiveDate:'2026-12-07',approval:'NOT_VERIFIED',
  submittedAtEvidence:'NOT_AVAILABLE'}),
 Object.freeze({version:'1.1',origin:'DEV_CODE_FIXTURE',
  displayedEffectiveDate:'2026-12-07',approval:'NOT_VERIFIED',
  submittedAtEvidence:'NOT_AVAILABLE'})
]);
function utc(value){
 if(typeof value!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(value))return null;
 const n=Date.parse(value);
 return Number.isFinite(n)&&new Date(n).toISOString().slice(0,19)===value.slice(0,19)?n:null;
}
function date(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;
 const n=Date.parse(value+'T00:00:00.000Z');
 return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===value?n:null;
}
const blocked=(reason,extra={})=>Object.freeze({
 status:'NEEDS_REVIEW',reason,environment:'DEV',readOnly:true,writes:0,
 termsVersionPinned:false,termsDigestMatches:false,
 submissionTermsMatch:false,contractSignedVerified:false,
 signerIdentityVerified:false,erpApproved:false,
 paymentEligible:false,passIssuable:false,...extra
});
const sha256=bytes=>createHash('sha256').update(bytes).digest();
const equalHash=(expected,actual)=>SHA.test(expected||'')&&
 timingSafeEqual(Buffer.from(expected,'hex'),actual);
function createDevContractTermsVersionRegistry({approvedTermsReader,submissionEvidenceReader}={}){
 if(approvedTermsReader?.kind!=='DEV_APPROVED_TERMS_REGISTRY_READ_ONLY'||
    typeof approvedTermsReader.readApprovedPin!=='function'||
    typeof approvedTermsReader.readExactTermsBytes!=='function'||
    submissionEvidenceReader?.kind!=='DEV_TRUSTED_SUBMISSION_EVIDENCE_READ_ONLY'||
    typeof submissionEvidenceReader.readSubmissionTerms!=='function')
  throw Error('DEV_TERMS_REGISTRY_TRUSTED_READERS_REQUIRED');
 return Object.freeze({
  listKnownVersions(){return KNOWN_VERSIONS;},
  async inspectSubmission(intakeSubmissionId){
   if(typeof intakeSubmissionId!=='string'||!ID.test(intakeSubmissionId))
    return blocked('DEV_INTAKE_ID_INVALID');
   let evidence;
   try{evidence=await submissionEvidenceReader.readSubmissionTerms(intakeSubmissionId);}
   catch(_){return blocked('DEV_SUBMISSION_EVIDENCE_READ_UNAVAILABLE');}
   if(!evidence)return blocked('DEV_SUBMISSION_EVIDENCE_MISSING');
   // A current web page or manually edited spreadsheet is not submission-time proof.
   if(evidence.projectId!==PROJECT||evidence.environment!=='DEV'||
     evidence.intakeSubmissionId!==intakeSubmissionId||
     evidence.captureSource!=='VERIFIED_PROVIDER_INGESTION'||
     evidence.sourceRecordAuthenticated!==true||
     evidence.sourceRecordImmutable!==true||
     !VERSION.test(evidence.displayedVersion||'')||
     !SHA.test(evidence.displayedTermsSha256||'')||
     utc(evidence.submittedAt)===null)
    return blocked('DEV_SUBMISSION_TERMS_PROVENANCE_UNVERIFIED');
   let pin;
   try{pin=await approvedTermsReader.readApprovedPin(evidence.displayedVersion);}
   catch(_){return blocked('DEV_TERMS_PIN_READ_UNAVAILABLE');}
   if(!pin)return blocked('DEV_TERMS_VERSION_NOT_PINNED');
   if(pin.status!=='APPROVED_PINNED')
    return blocked('DEV_TERMS_VERSION_NOT_APPROVED');
   if(pin.projectId!==PROJECT||pin.environment!=='DEV'||
      pin.version!==evidence.displayedVersion||
      pin.approvalSource!=='INDEPENDENT_OPERATOR_REGISTRY'||
      pin.approvalRecordImmutable!==true||
      !ID.test(pin.approvalRecordId||'')||
      !SHA.test(pin.termsSha256||'')||
      date(pin.effectiveFrom)===null||
      (pin.effectiveUntil!==null&&pin.effectiveUntil!==undefined&&
       (date(pin.effectiveUntil)===null||pin.effectiveUntil<=pin.effectiveFrom))||
      utc(pin.approvedAt)===null)
    return blocked('DEV_TERMS_PIN_PROVENANCE_UNVERIFIED');
   const submitted=utc(evidence.submittedAt);
   if(utc(pin.approvedAt)>submitted)
    return blocked('DEV_TERMS_PIN_POSTDATES_SUBMISSION');
   const submissionDay=seoulDay(submitted);
   if(submissionDay<pin.effectiveFrom||
      (pin.effectiveUntil&&submissionDay>=pin.effectiveUntil))
    return blocked('DEV_TERMS_OUTSIDE_VALIDITY_WINDOW');
   let original;
   try{original=await approvedTermsReader.readExactTermsBytes(evidence.displayedVersion);}
   catch(_){return blocked('DEV_TERMS_BYTES_READ_UNAVAILABLE');}
   if(!Buffer.isBuffer(original)||original.length===0||
      original.length>MAX_TERMS_BYTES)
    return blocked('DEV_TERMS_ORIGINAL_BYTES_INVALID');
   const digest=sha256(original);
   if(!equalHash(pin.termsSha256,digest))
    return blocked('DEV_TERMS_PIN_DIGEST_MISMATCH');
   if(!timingSafeEqual(Buffer.from(evidence.displayedTermsSha256,'hex'),digest))
    return blocked('DEV_SUBMISSION_TERMS_DIGEST_MISMATCH');
   // Even approved pinned bytes and verified submission-time display digest
   // do not establish signer identity, acceptance or signed contract authenticity.
   return blocked('DEV_TERMS_PIN_MATCH_ONLY',{
    termsVersionPinned:true,termsDigestMatches:true,submissionTermsMatch:true
   });
  }
 });
}
module.exports={PROJECT,KNOWN_VERSIONS,MAX_TERMS_BYTES,createDevContractTermsVersionRegistry};
