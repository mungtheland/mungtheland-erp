'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {DEFAULT_CONTRACT_TARGET}=require('./admission-intake');
const {PROJECT,SOURCE_SLUG,INITIAL_NEW_SPEND_KRW,REQUIRED_EVIDENCE,
 auditDevContractZeroSpendObservation:audit}=
 require('./dev-contract-zero-spend-evidence-audit');
const doc=fs.readFileSync(
 path.join(__dirname,'DEV_TALLY_FORM_TERMS_OBSERVED_2026-12-01.md'),'utf8');
const baseline=()=>({observationMarkdown:doc});
function safe(x){
 assert.equal(x.status,'NEEDS_REVIEW');
 assert.equal(x.environment,'DEV');assert.equal(x.projectId,PROJECT);
 assert.equal(x.readOnly,true);assert.equal(x.writes,0);
 assert.equal(x.initialNewSpendBudgetKrw,0);
 assert.equal(x.additionalInfrastructureProvisioned,false);
 assert.equal(x.paidCloudEnabled,false);
 assert.equal(x.deploymentAllowed,false);
 assert.equal(x.sourceIsCheckedInObservationOnly,true);
 for(const k of ['observedTermsApproved','approvedVersionPinned',
  'originalDisplayedTermsVerified','signatureOriginalVerified',
  'signerIdentityVerified','contractSignedVerified','erpApproved',
  'paymentEligible','passIssuable'])assert.equal(x[k],false);
 assert.deepEqual(x.missingIndependentEvidence,REQUIRED_EVIDENCE);
 const text=JSON.stringify(x);
 assert.equal(text.includes('PRIVATE_CUSTOMER_NAME'),false);
 assert.equal(text.includes('SENSITIVE_SIGNATURE'),false);
 assert.equal(text.includes('o9JOLlM'),false);
}
test('current source: observed DEV v1.0 vs code v1.1, zero new spend, fail closed',()=>{
 const r=audit(baseline());safe(r);
 assert.equal(PROJECT,'mungtheland-guardian-test');
 assert.equal(SOURCE_SLUG,'OQGrdk');
 assert.equal(INITIAL_NEW_SPEND_KRW,0);
 assert.equal(DEFAULT_CONTRACT_TARGET.version,'1.1');
 assert.equal(DEFAULT_CONTRACT_TARGET.effectiveDate,'2026-12-07');
 assert.equal(r.reason,'DEV_PUBLIC_OBSERVED_CONTRACT_VERSION_DRIFT');
 assert.equal(r.observedVersion,'1.0');assert.equal(r.codeVersion,'1.1');
 assert.equal(r.observedEffectiveDate,'2026-12-07');
 assert.equal(r.codeEffectiveDate,'2026-12-07');
 assert.equal(r.historicalSubmissionPredatesObservedEffectiveDate,true);
 assert.equal(r.observationDate,'2026-12-01');
 assert.equal(r.observedArticleCount,8);
 assert.match(r.observedReferenceArticlesSha256,/^[a-f0-9]{64}$/);
 assert.equal(r.referenceDigestIsActualAcceptedTermsProof,false);
});
test('public v1.0 aligned synthetically cannot override an earlier submission date',()=>{
 const r=audit({...baseline(),contractTarget:{
  version:'1.0',effectiveDate:'2026-12-07'
 }});safe(r);
 assert.equal(r.reason,'DEV_HISTORICAL_SUBMISSION_PREDATES_TERMS_EFFECTIVE_DATE');
 assert.equal(r.publicFormCodeVersionMatch,true);
 assert.equal(r.historicalSubmissionPredatesObservedEffectiveDate,true);
});
test('matching version and post-effective date is still NOT historic accepted terms proof',()=>{
 const r=audit({...baseline(),contractTarget:{
  version:'1.0',effectiveDate:'2026-12-07'
 },historicalSubmissionDate:'2026-12-08'});safe(r);
 assert.equal(r.reason,'DEV_PUBLIC_OBSERVATION_NOT_SUBMISSION_PROOF');
 assert.equal(r.publicFormCodeVersionMatch,true);
 assert.equal(r.historicalSubmissionPredatesObservedEffectiveDate,false);
});
test('version equal but effective date changed still fails closed',()=>{
 const r=audit({...baseline(),contractTarget:{
  version:'1.0',effectiveDate:'2026-12-08'
 },historicalSubmissionDate:'2026-12-08'});safe(r);
 assert.equal(r.reason,'DEV_PUBLIC_OBSERVED_CONTRACT_EFFECTIVE_DATE_DRIFT');
});
test('nonzero initial spending request is disallowed even for an otherwise valid source',()=>{
 for(const initialNewSpendBudgetKrw of [1,1000,0.01,-1,'0',null]){
  const r=audit({...baseline(),initialNewSpendBudgetKrw});safe(r);
  assert.equal(r.reason,'DEV_INITIAL_BUDGET_MUST_REMAIN_ZERO');
 }
});
test('original reference text is not an approved pin or a provider snapshot',()=>{
 const r=audit(baseline());safe(r);
 assert.equal(r.approvedVersionPinned,false);
 assert.equal(r.originalDisplayedTermsVerified,false);
 assert.equal(r.signatureOriginalVerified,false);
 assert.equal(r.referenceDigestIsActualAcceptedTermsProof,false);
});
test('missing source or excessive source size cannot pass',()=>{
 for(const observationMarkdown of [undefined,null,'',{},'x'.repeat(300000)]){
  const r=audit({observationMarkdown});safe(r);
  assert.equal(r.reason,'DEV_PUBLIC_OBSERVATION_SOURCE_INVALID');
 }
});
test('operating Tally and other share URLs fail form allowlist',()=>{
 for(const next of ['PRzER1','VpJWxM','OQ7P27']){
  const r=audit({observationMarkdown:doc.replace('https://tally.so/r/OQGrdk',
   'https://tally.so/r/'+next)});safe(r);
  assert.equal(r.reason,'DEV_PUBLIC_OBSERVATION_FORM_MISMATCH');
 }
});
test('malformed and missing version source metadata fail closed',()=>{
 const changed=[
  doc.replace('**화면 표시 계약 버전:** **1.0**',
   '**화면 표시 계약 버전:** **v1.0**'),
  doc.replace('**화면 표시 계약 버전:** **1.0**',
   '**화면 표시 계약 버전:** '),
  doc.replace('**관찰일:** 2026-12-01',
   '**관찰일:** UNKNOWN')
 ];
 for(const observationMarkdown of changed){
  const r=audit({observationMarkdown});safe(r);
  assert.equal(r.reason,'DEV_PUBLIC_OBSERVATION_METADATA_INVALID');
 }
});
test('invalid observed effective date cannot become approved history',()=>{
 for(const replacement of ['2026.02.30','2026.13.01','2026.12.32']){
  const r=audit({observationMarkdown:doc.replace(
   '**화면 표시 시행일:** **2026.12.07**',
   '**화면 표시 시행일:** **'+replacement+'**')});safe(r);
  assert.equal(r.reason,'DEV_PUBLIC_OBSERVATION_METADATA_INVALID');
 }
});
test('missing or duplicate article heading makes reference incomplete',()=>{
 for(const observationMarkdown of [
  doc.replace('## 제4조 (건강관리 및 응급상황)','### 제4조 (건강관리 및 응급상황)'),
  doc.replace('## 제4조 (건강관리 및 응급상황)','## 제5조 (건강관리 및 응급상황)'),
  doc.replace('## 제8조 (기타)','## 제9조 (기타)')
 ]){
  const r=audit({observationMarkdown});safe(r);
  assert.equal(r.reason,'DEV_PUBLIC_OBSERVATION_ARTICLES_INCOMPLETE');
 }
});
test('SHA-256 is an observation-note digest only, and changes with reference article text',()=>{
 const r=audit(baseline());safe(r);
 const changed=doc.replace('합리적인 주의의무','변경된 주의의무');
 const x=audit({observationMarkdown:changed});safe(x);
 assert.equal(x.reason,'DEV_PUBLIC_OBSERVED_CONTRACT_VERSION_DRIFT');
 assert.notEqual(r.observedReferenceArticlesSha256,x.observedReferenceArticlesSha256);
});
test('CRLF vs LF does not change the checked-in observation article digest',()=>{
 // Git on Windows may have already checked out this Markdown as CRLF.
 // Normalize once before generating two equivalent newline variants.
 const lf=doc.replace(/\r\n/g,'\n');
 const crlf=lf.replace(/\n/g,'\r\n');
 const a=audit({observationMarkdown:lf});
 const b=audit({observationMarkdown:crlf});
 safe(a);safe(b);
 assert.equal(a.observedReferenceArticlesSha256,b.observedReferenceArticlesSha256);
});
test('invalid code target and future/invalid submission dates cannot pass',()=>{
 const cases=[
  {contractTarget:{version:'v1.1',effectiveDate:'2026-12-07'}},
  {contractTarget:{version:'1.1',effectiveDate:'2026-02-30'}},
  {contractTarget:{}},
  {historicalSubmissionDate:'2026-02-30'},
  {historicalSubmissionDate:'not-a-date'}
 ];
 for(const p of cases){
  const r=audit({...baseline(),...p});safe(r);
  assert.equal(r.reason,'DEV_PUBLIC_OBSERVATION_METADATA_INVALID');
 }
});
test('even if metadata is changed to align versions, code never signs or approves',()=>{
 const observedAs11=doc.replace('**화면 표시 계약 버전:** **1.0**',
  '**화면 표시 계약 버전:** **1.1**');
 const r=audit({observationMarkdown:observedAs11,
  historicalSubmissionDate:'2026-12-08'});safe(r);
 assert.equal(r.reason,'DEV_PUBLIC_OBSERVATION_NOT_SUBMISSION_PROOF');
});
test('private material cannot be included in returned diagnostic result',()=>{
 const observationMarkdown=doc+'\nPRIVATE_CUSTOMER_NAME\nSENSITIVE_SIGNATURE\n';
 const r=audit({observationMarkdown});safe(r);
 assert.equal(Object.hasOwn(r,'originalText'),false);
 assert.equal(Object.hasOwn(r,'rawSignature'),false);
 assert.equal(Object.hasOwn(r,'signerName'),false);
});
