'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {assessDevContractVersionObservation:inspect}=require('./dev-contract-version-observation');
const baseline={
 environment:'DEV',observedFormVersion:'1.0',codeContractVersion:'1.1',
 observedFormEffectiveDate:'2026-12-07',submissionDate:'2026-12-01'
};
function safe(out){
 assert.equal(out.status,'NEEDS_REVIEW');
 assert.equal(out.environment,'DEV');
 assert.equal(out.readOnly,true);
 assert.equal(out.writes,0);
 for(const key of ['contractVersionVerified','contractSignedVerified',
  'signerIdentityVerified','erpApproved','paymentEligible','passIssuable'])
  assert.equal(out[key],false);
}
test('live DEV form v1.0 vs code fixture v1.1 remains blocked',()=>{
 const r=inspect(baseline);safe(r);
 assert.equal(r.reason,'DEV_PUBLIC_FORM_CODE_VERSION_DRIFT');
 assert.equal(r.publicFormCodeVersionMatch,false);
 assert.equal(r.submissionPredatesObservedEffectiveDate,true);
});
test('matching public and code version still does not establish prior displayed terms',()=>{
 const r=inspect({...baseline,codeContractVersion:'1.0',submissionDate:'2026-12-07'});
 safe(r);
 assert.equal(r.reason,'DEV_PUBLIC_FORM_OBSERVATION_NOT_SUBMISSION_PROOF');
 assert.equal(r.publicFormCodeVersionMatch,true);
});
test('later effective date remains blocked even if versions match',()=>{
 const r=inspect({...baseline,codeContractVersion:'1.0'});
 safe(r);
 assert.equal(r.reason,'DEV_SUBMISSION_PREDATES_OBSERVED_EFFECTIVE_DATE');
});
test('bad DEV metadata fails closed without echoing raw values',()=>{
 for(const override of [
  {environment:'PROD'},{observedFormVersion:'<script>'},
  {codeContractVersion:'v1.1'},{observedFormEffectiveDate:'2026-02-30'},
  {submissionDate:'2026-13-01'}, {submissionDate:'bad'}
 ]){
  const r=inspect({...baseline,...override});safe(r);
  assert.equal(r.reason,'DEV_CONTRACT_VERSION_AUDIT_INPUT_INVALID');
  assert.equal(JSON.stringify(r).includes('<script>'),false);
 }
});
test('missing inputs never signify approval or signed terms',()=>{
 safe(inspect());
});
