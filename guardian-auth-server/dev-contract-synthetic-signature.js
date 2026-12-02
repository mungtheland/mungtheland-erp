'use strict';

const {createHash}=require('node:crypto');
const {FORM_ID,EFFECTIVE_DATE,CONSENTS}=require('./dev-contract-evidence-linkage-plan');
const {PINS}=require('./dev-tally-current-question-pins');
const {verifyDevContractV11Reference}=require('./dev-contract-v11-reference');
const {imageMime}=require('./dev-tally-signature-image-readonly');

const digest=value=>createHash('sha256').update(value).digest('hex');
const idPattern=/^SYNTHETIC_DEV_[A-Z0-9_-]{1,36}$/;
const utcPattern=/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const effectiveFrom=Date.parse(EFFECTIVE_DATE+'T00:00:00+09:00');

function verifySyntheticContractSignatures({mode,records,readExpectedFixture}={}){
 const fail=reason=>Object.freeze({
  status:'NEEDS_REVIEW',reason,syntheticFixtureMatches:false,
  providerAuthenticated:false,contractSignedVerified:false,
  paymentEligible:false,passIssuable:false,writes:0
 });
 if(mode!=='TEST_ONLY_SYNTHETIC'||typeof readExpectedFixture!=='function'||!Array.isArray(records)||records.length<1||records.length>20)
  return fail('DEV_SIGNATURE_FIXTURE_INPUT_INVALID');

 const {termsSha256}=verifyDevContractV11Reference();
 const submissionIds=new Set(),imageDigests=new Set();
 for(const record of records){
  if(!record||record.formId!==FORM_ID||typeof record.submissionId!=='string'||
     !idPattern.test(record.submissionId)||record.version!=='1.1'||
     record.effectiveDate!==EFFECTIVE_DATE||record.termsSha256!==termsSha256)
   return fail('DEV_SIGNATURE_FIXTURE_CONTRACT_MISMATCH');
  if(typeof record.submittedAt!=='string'||!utcPattern.test(record.submittedAt))
   return fail('DEV_SIGNATURE_FIXTURE_OUTSIDE_VALIDITY_WINDOW');
  const timestamp=Date.parse(record.submittedAt);
  if(!Number.isFinite(timestamp)||new Date(timestamp).toISOString()!==record.submittedAt||
     timestamp<effectiveFrom)
   return fail('DEV_SIGNATURE_FIXTURE_OUTSIDE_VALIDITY_WINDOW');
  if(CONSENTS.some(key=>{
   const answer=record.consents?.[key];
   return answer?.value!==true||answer.questionId!==PINS[key].questionId||
    answer.submissionId!==record.submissionId;
  }))return fail('DEV_SIGNATURE_FIXTURE_CONSENTS_INVALID');

  const expected=readExpectedFixture(record.submissionId);
  if(!expected||expected.submittedAt!==record.submittedAt||expected.version!==record.version||
     expected.termsSha256!==termsSha256)
   return fail('DEV_SIGNATURE_FIXTURE_CONTRACT_MISMATCH');
  const signer=record.signer;
  if(typeof signer?.name!=='string'||!/^TEST ONLY [A-Z]{2,40}$/.test(signer.name)||
     signer.name!==expected.signerName||signer.submissionId!==record.submissionId)
   return fail('DEV_SIGNATURE_FIXTURE_SIGNER_INVALID');

  const image=record.signature;
  if(!image||image.mimeType!=='image/png'||imageMime(image.bytes)!==image.mimeType||
     image.bytes.length!==image.byteLength||
     image.questionId!==PINS.signature.questionId||image.submissionId!==record.submissionId||
     image.bytes.subarray(-12).toString('hex')!=='0000000049454e44ae426082')
   return fail('DEV_SIGNATURE_FIXTURE_IMAGE_INVALID');
  const sha256=digest(image.bytes);
  if(sha256!==image.sha256||sha256!==expected.signatureSha256)return fail('DEV_SIGNATURE_FIXTURE_IMAGE_DIGEST_MISMATCH');
  if(submissionIds.has(record.submissionId)||imageDigests.has(sha256))
   return fail('DEV_SIGNATURE_FIXTURE_DUPLICATE');
  submissionIds.add(record.submissionId);
  imageDigests.add(sha256);
 }

 return Object.freeze({...fail('DEV_SIGNATURE_FIXTURES_MATCH_ONLY'),syntheticFixtureMatches:true});
}

module.exports={verifySyntheticContractSignatures};
