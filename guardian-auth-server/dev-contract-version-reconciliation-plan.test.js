'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {DEFAULT_CONTRACT_TARGET}=require('./admission-intake');
const {PROJECT,SOURCE_SLUG,MAX_BYTES,
 assessDevContractVersionReconciliation:assess}=
 require('./dev-contract-version-reconciliation-plan');
const note=fs.readFileSync(
 path.join(__dirname,'DEV_TALLY_FORM_TERMS_OBSERVED_2026-12-01.md'),'utf8');
const base=()=>({observationMarkdown:note});
function proposed(){
 const n=note.replace(/\r\n/g,'\n');
 const start=n.indexOf('## 제1조 (');
 const end=n.indexOf('\n---',start);
 assert.ok(start>0&&end>start);
 return n.slice(start,end).trimEnd();
}
function safe(x){
 assert.equal(x.environment,'DEV');assert.equal(x.projectId,PROJECT);
 assert.equal(x.status,'NEEDS_REVIEW');assert.equal(x.readOnly,true);
 assert.equal(x.writes,0);assert.equal(x.initialNewSpendBudgetKrw,0);
 assert.equal(x.deploymentAllowed,false);
 assert.equal(x.additionalInfrastructureProvisioned,false);
 assert.equal(x.proposedTextApproved,false);
 assert.equal(x.submissionTimeDisplayedTermsVerified,false);
 assert.equal(x.signerIdentityVerified,false);
 assert.equal(x.contractSignedVerified,false);assert.equal(x.erpApproved,false);
 assert.equal(x.paymentEligible,false);assert.equal(x.passIssuable,false);
 assert.equal(x.historicalSubmissionReclassified,false);
 assert.equal(JSON.stringify(x).includes('PRIVATE_SIGNER_NAME'),false);
 assert.equal(JSON.stringify(x).includes('PRIVATE_SIGNATURE_BYTES'),false);
 assert.equal(Object.hasOwn(x,'originalTerms'),false);
 assert.equal(Object.hasOwn(x,'proposedText'),false);
}
test('observed v1.0 and current ERP v1.1 remain separate',()=>{
 const r=assess(base());safe(r);
 assert.equal(DEFAULT_CONTRACT_TARGET.version,'1.1');
 assert.equal(DEFAULT_CONTRACT_TARGET.effectiveDate,'2026-12-07');
 assert.equal(SOURCE_SLUG,'OQGrdk');assert.equal(PROJECT,'mungtheland-guardian-test');
 assert.equal(MAX_BYTES,256*1024);
 assert.equal(r.currentObservedFormVersion,'1.0');
 assert.equal(r.erpConfiguredVersion,'1.1');
 assert.equal(r.reason,'DEV_V11_EXACT_TEXT_NOT_AVAILABLE');
});
test('existing eight reference articles fingerprinted without treating note as approved',()=>{
 const r=assess(base());safe(r);
 assert.equal(r.observedArticleCount,8);
 assert.equal(r.observedArticleHashes.length,8);
 assert.equal(new Set(r.observedArticleHashes).size,8);
 for(const digest of r.observedArticleHashes)
  assert.match(digest,/^[a-f0-9]{64}$/);
 assert.equal(r.v10ObservationOnly,true);
 assert.equal(r.v11ExactTextAvailable,false);
 assert.equal(r.historical2026Dec01SubmissionBlocked,true);
});
test('matching eight copied articles cannot approve a relabelled v1.1',()=>{
 const r=assess({...base(),proposedV11Terms:proposed()});safe(r);
 assert.equal(r.reason,'DEV_V11_PROPOSAL_ARTICLES_MATCH_BUT_UNAPPROVED');
 assert.equal(r.v11ExactTextAvailable,true);
 assert.equal(r.proposalComparisonOnly,true);
 assert.equal(r.proposedArticleCount,8);
 assert.deepEqual(r.changedArticleNumbers,[]);
 assert.equal(r.observedAndProposedArticleTextMatches,true);
 assert.deepEqual(r.observedArticleHashes,r.proposedArticleHashes);
});
test('single change in liability clause 3 flags precisely article 3',()=>{
 const changed=proposed().replace(
  '고의·과실이 없는 사고의 손해배상',
  '고의·과실이 있는 사고의 손해배상');
 assert.notEqual(changed,proposed());
 const r=assess({...base(),proposedV11Terms:changed});safe(r);
 assert.equal(r.reason,'DEV_V11_PROPOSAL_ARTICLE_DIFFERENCES_REVIEW_REQUIRED');
 assert.deepEqual(r.changedArticleNumbers,[3]);
 assert.equal(r.observedAndProposedArticleTextMatches,false);
});
test('two independent edits flag article 4 and 7 only',()=>{
 const changed=proposed()
  .replace('긴급상황에서 보호자와 연락이 닿지 않는 경우',
   '응급상황에서 보호자와 연락이 닿지 않는 경우')
  .replace('인수하지 않고 연락이 두절되거나',
   '인수하지 않고 연락이 되지 않거나');
 const r=assess({...base(),proposedV11Terms:changed});safe(r);
 assert.deepEqual(r.changedArticleNumbers,[4,7]);
});
test('line endings do not create fictitious clause changes',()=>{
 const source=note.replace(/\r\n/g,'\n');
 const text=proposed().replace(/\n/g,'\r\n');
 const r=assess({observationMarkdown:source.replace(/\n/g,'\r\n'),
  proposedV11Terms:text});safe(r);
 assert.equal(r.reason,'DEV_V11_PROPOSAL_ARTICLES_MATCH_BUT_UNAPPROVED');
 assert.deepEqual(r.changedArticleNumbers,[]);
});
test('missing proposed v1.1 exact text reports uncertainty, not version alignment',()=>{
 for(const proposedV11Terms of [undefined,null]){
  const r=assess({...base(),proposedV11Terms});safe(r);
  assert.equal(r.reason,'DEV_V11_EXACT_TEXT_NOT_AVAILABLE');
  assert.equal(r.v11ExactTextAvailable,false);
 }
});
test('incomplete, reordered, duplicate or omitted numbered articles blocked',()=>{
 const text=proposed();
 const variants=[
  text.replace('## 제4조 (건강관리 및 응급상황)','## 제5조 (건강관리 및 응급상황)'),
  text.replace('## 제8조 (기타)','## 제9조 (기타)'),
  text.replace('## 제1조 (서비스 및 안전관리)','## 제0조 (서비스 및 안전관리)'),
  text.replace('## 제3조 (물림사고 및 손해배상)','### 제3조 (물림사고 및 손해배상)'),
  text.slice(text.indexOf('## 제2조 (')),
  text+'\n## 제9조 (추가)'
 ];
 for(const proposedV11Terms of variants){
  const r=assess({...base(),proposedV11Terms});safe(r);
  assert.equal(r.reason,'DEV_V11_PROPOSED_ARTICLES_INVALID');
 }
});
test('version and effective date mismatches cannot be accepted',()=>{
 for(const change of [
  {proposedVersion:'1.0'},
  {proposedVersion:'2.0'},
  {proposedVersion:'1.1 ',proposedEffectiveDate:'2026-12-07'},
  {proposedEffectiveDate:'2026-12-01'},
  {proposedEffectiveDate:'2027-01-01'}
 ]){
  const r=assess({...base(),proposedV11Terms:proposed(),...change});safe(r);
  assert.equal(r.reason,'DEV_V11_PROPOSAL_VERSION_OR_DATE_UNVERIFIED');
  assert.notEqual(r.proposalComparisonOnly,true);
 }
});
test('wrong original form and revised public observation metadata block baseline',()=>{
 for(const changedNote of [
  note.replace('https://tally.so/r/OQGrdk','https://tally.so/r/PRzER1'),
  note.replace('**화면 표시 계약 버전:** **1.0**',
   '**화면 표시 계약 버전:** **1.1**'),
  note.replace('**화면 표시 시행일:** **2026.12.07**',
   '**화면 표시 시행일:** **2026.12.08**')
 ]){
  const r=assess({observationMarkdown:changedNote,
   proposedV11Terms:proposed()});safe(r);
  assert.equal(r.reason,'DEV_V10_REFERENCE_NOT_VERIFIED');
 }
});
test('unverified incomplete public reference text cannot be accepted',()=>{
 const corrupt=note.replace('## 제7조 (위탁 종료 후 미인수)',
  '### 제7조 (위탁 종료 후 미인수)');
 const r=assess({observationMarkdown:corrupt,proposedV11Terms:proposed()});
 safe(r);assert.equal(r.reason,'DEV_V10_REFERENCE_NOT_VERIFIED');
});
test('nonzero or nonnumeric cost rejects proposal before parsing',()=>{
 for(const initialNewSpendBudgetKrw of [-1,1,10,'0',null,0.001]){
  const r=assess({...base(),proposedV11Terms:proposed(),
   initialNewSpendBudgetKrw});safe(r);
  assert.equal(r.reason,'DEV_VERSION_RECONCILIATION_BUDGET_NOT_ZERO');
 }
});
test('oversized, invalid UTF-8, or nontext proposal is not accepted',()=>{
 for(const proposedV11Terms of [
  '',{},[],Buffer.alloc(MAX_BYTES+1),
  Buffer.from([255,254,253]),'A'.repeat(MAX_BYTES+1)
 ]){
  const r=assess({...base(),proposedV11Terms});safe(r);
  assert.equal(r.reason,'DEV_V11_PROPOSED_ARTICLES_INVALID');
 }
});
test('input private material is never echoed into audit response',()=>{
 const input=proposed().replace('제1조 (서비스 및 안전관리)',
  '제1조 (PRIVATE_SIGNER_NAME PRIVATE_SIGNATURE_BYTES)');
 const r=assess({...base(),proposedV11Terms:input});safe(r);
 assert.deepEqual(r.changedArticleNumbers,[1]);
});
test('observed-only reference has no authority over earlier 2026-12-01 submission',()=>{
 const r=assess({...base(),proposedV11Terms:proposed()});safe(r);
 assert.equal(r.historical2026Dec01SubmissionBlocked,true);
 assert.equal(r.submissionTimeDisplayedTermsVerified,false);
 assert.equal(r.historicalSubmissionReclassified,false);
 assert.equal(r.proposedTextApproved,false);
});
