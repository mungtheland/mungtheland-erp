'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {PINS}=require('./dev-tally-current-question-pins');
const {CONSENTS}=require('./dev-contract-evidence-linkage-plan');
const {PNG}=require('./dev-contract-synthetic-local-archive');
const {termsSha256}=require('./DEV_CONTRACT_V11_REFERENCE_DIGESTS_2026-12-02.json');
const {verifySyntheticContractSignatures:verify}=require('./dev-contract-synthetic-signature');

const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
function fixture(submissionId='SYNTHETIC_DEV_SIGNATURE'){
 return {
  formId:'OQGrdk',submissionId,version:'1.1',effectiveDate:'2026-12-07',
  submittedAt:'2026-12-06T15:00:00.000Z',termsSha256,
  consents:Object.fromEntries(CONSENTS.map(key=>[key,{
   value:true,questionId:PINS[key].questionId,submissionId
  }])),
  signer:{name:'TEST ONLY SIGNER',submissionId},
  signature:{bytes:Buffer.from(PNG),byteLength:PNG.length,sha256:hash(PNG),
   mimeType:'image/png',questionId:PINS.signature.questionId,submissionId}
 };
}
const expected={
 submittedAt:'2026-12-06T15:00:00.000Z',version:'1.1',termsSha256,
 signerName:'TEST ONLY SIGNER',signatureSha256:hash(PNG)
};
const check=(...records)=>verify({mode:'TEST_ONLY_SYNTHETIC',records,readExpectedFixture:()=>expected});

test('synthetic five consents, signer and PNG bytes bind to one reference and KST submission',()=>{
 const result=check(fixture());
 assert.equal(result.syntheticFixtureMatches,true);
 for(const key of ['providerAuthenticated','contractSignedVerified','paymentEligible','passIssuable'])
  assert.equal(result[key],false);
 assert.equal(result.writes,0);
});

test('rejects missing and cross-submission consents, mismatched signer, and pre-effective data',()=>{
 for(const key of CONSENTS){
  const row=fixture();
  delete row.consents[key];
  assert.equal(check(row).reason,'DEV_SIGNATURE_FIXTURE_CONSENTS_INVALID');
 }
 const row=fixture();
 row.consents.contract.submissionId='SYNTHETIC_DEV_OTHER';
 assert.equal(check(row).reason,'DEV_SIGNATURE_FIXTURE_CONSENTS_INVALID');
 assert.equal(check({...fixture(),signer:{...row.signer,name:'TEST ONLY OTHER'}}).reason,
  'DEV_SIGNATURE_FIXTURE_SIGNER_INVALID');
 assert.equal(check({...fixture(),submittedAt:'2026-12-06T14:59:59.999Z'}).reason,
  'DEV_SIGNATURE_FIXTURE_OUTSIDE_VALIDITY_WINDOW');
 assert.equal(check({...fixture(),submittedAt:'2026-12-06T15:00:01.000Z'}).reason,
  'DEV_SIGNATURE_FIXTURE_CONTRACT_MISMATCH');
});

test('rejects the wrong media and changed original bytes even after digest substitution',()=>{
 const row=fixture();
 row.signature.bytes[0]=0;
 assert.equal(check(row).reason,'DEV_SIGNATURE_FIXTURE_IMAGE_INVALID');
 const altered=fixture();
 altered.signature.bytes[30]^=1;
 altered.signature.sha256=hash(altered.signature.bytes);
 assert.equal(check(altered).reason,'DEV_SIGNATURE_FIXTURE_IMAGE_DIGEST_MISMATCH');
});

test('rejects duplicate submission or signature',()=>{
 assert.equal(check(fixture(),fixture()).reason,'DEV_SIGNATURE_FIXTURE_DUPLICATE');
 assert.equal(check(fixture(),fixture('SYNTHETIC_DEV_OTHER')).reason,'DEV_SIGNATURE_FIXTURE_DUPLICATE');
});
