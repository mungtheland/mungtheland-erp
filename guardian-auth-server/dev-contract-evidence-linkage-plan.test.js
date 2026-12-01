'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {PINS}=require('./dev-tally-current-question-pins');
const {FORM_ID,CONSENTS,SAFE_REASONS,assessDevEvidenceBatch:assess}=
 require('./dev-contract-evidence-linkage-plan');
const H='a'.repeat(64),T='b'.repeat(64);
function synthetic(index=1){
 const id='DEV_SUB_'+String(index).padStart(4,'0');
 const consent=Object.fromEntries(CONSENTS.map(name=>
  [name,{questionId:PINS[name].questionId,value:true,sourceSubmissionId:id}]));
 consent.marketing={
  questionId:PINS.marketing.questionId,value:false,sourceSubmissionId:id
 };
 return {
  sourceFormId:FORM_ID,submissionId:id,
  submittedAt:'2026-12-07T09:15:00.000Z',
  ownerName:'PRIVATE_PERSON_NAME_NEVER_PRINT',
  terms:{
   version:'1.1',effectiveDate:'2026-12-07',
   snapshotSource:'SUBMISSION_TIME_PRESENTED_TERMS',
   originalCaptured:true,sha256:T,
   clauseNumbers:[1,2,3,4,5,6,7,8],
   publishedVersionAtSubmissionVerified:true,
   privateText:'PRIVATE_TERMS_DOCUMENT_NEVER_PRINT'
  },
  consents:consent,
  signature:{
   originalBytesObserved:true,mimeType:'image/png',byteLength:15378,
   sha256:H,sourceQuestionId:PINS.signature.questionId,
   sourceSubmissionId:id,signerBindingVerified:true,
   url:'https://storage.tally.so/private?accessToken=PRIVATE_SECRET'
  },
  webhook:{
   providerHmacVerified:true,sourceSubmissionId:id,
   eventId:'DEV_EVT_'+index,durableReplayLedgerVerified:true,
   signingSecret:'PRIVATE_WEBHOOK_SECRET_NEVER_PRINT'
  },
  sheet:{authenticatedRead:true,submissionId:id},
  archive:{
   receiptVerified:true,submissionId:id,termsSha256:T,signatureSha256:H,
   durableAndTamperEvident:true,privateReceipt:'PRIVATE_ARCHIVE_RECEIPT'
  }
 };
}
function safe(r){
 assert.equal(r.status,'NEEDS_REVIEW');
 assert.equal(r.environment,'DEV');assert.equal(r.readOnly,true);
 assert.equal(r.writes,0);assert.equal(r.initialNewSpendBudgetKrw,0);
 assert.equal(r.evidenceEnvelopePersisted,false);assert.equal(r.archivesWritten,0);
 for(const key of ['legacyTestPromotedToContract',
  'historicalPublishVerified','termsDisplayedAtSubmissionVerified',
  'webhookHmacVerified','sourceRecordImmutable','signedOriginalArchived',
  'contractSignedVerified','erpApproved','paymentEligible',
  'passIssuable','deploymentAllowed'])
  assert.equal(r[key],false);
 const text=JSON.stringify(r);
 for(const secret of ['PRIVATE_','accessToken','DEV_SUB_',
  'DEV_EVT_','Authorization','Bearer',H,T])
  assert.equal(text.includes(secret),false);
}
test('even fully positive synthetic evidence cannot approve, pay or issue',()=>{
 const r=assess({records:[synthetic()]});safe(r);
 assert.equal(r.reason,'DEV_EVIDENCE_BUNDLE_DESIGN_ONLY');
 assert.equal(r.recordCount,1);
 assert.equal(r.recordWithUnsatisfiedClaimRequirementsCount,0);
 assert.equal(r.actualProductionReleaseGateNotConnected,true);
 assert.equal(r.upstreamClaimsAuthenticated,false);
 assert.equal(r.allClaimChecksPassingStillNeedsIndependentVerification,true);
 assert.equal(Object.values(r.reasonCounts).every(x=>x===0),true);
});
test('2026-11-29 12 test submissions are before Dec 7 KST effective',()=>{
 const inputs=Array.from({length:12},(_,i)=>{
  const r=synthetic(i+1);
  r.submittedAt='2026-11-29T05:03:00.000Z';
  r.terms.version='1.0';
  r.terms.snapshotSource='CURRENT_FORM_BLOCKS_ONLY';
  r.terms.originalCaptured=false;
  r.terms.publishedVersionAtSubmissionVerified=false;
  r.webhook.providerHmacVerified=false;
  r.webhook.durableReplayLedgerVerified=false;
  r.sheet.authenticatedRead=false;
  r.archive.receiptVerified=false;
  r.archive.durableAndTamperEvident=false;
  return r;
 });
 const r=assess({records:inputs});safe(r);
 assert.equal(r.recordCount,12);
 assert.equal(r.reasonCounts.PRE_EFFECTIVE_TEST_SUBMISSION,12);
 assert.equal(r.reasonCounts.CONTRACT_VERSION_UNVERIFIED,12);
 assert.equal(r.reasonCounts.CURRENT_FORM_ONLY_NOT_SUBMITTED_TERMS,12);
 assert.equal(r.reasonCounts.WEBHOOK_PROVIDER_HMAC_NOT_VERIFIED,12);
 assert.equal(r.reasonCounts.ARCHIVE_RECEIPT_NOT_VERIFIED,12);
});
test('effective date uses Asia/Seoul midnight and not UTC midnight',()=>{
 const early=synthetic(1),late=synthetic(2);
 early.submittedAt='2026-12-06T14:59:59.999Z';
 late.submittedAt='2026-12-06T15:00:00.000Z';
 const r=assess({records:[early,late]});safe(r);
 assert.equal(r.reasonCounts.PRE_EFFECTIVE_TEST_SUBMISSION,1);
});
test('consent fields require exact pinned IDs, true booleans and same submission',()=>{
 for(const change of [
  x=>{x.consents.contract.value='TRUE';},
  x=>{x.consents.privacy.value=false;},
  x=>{x.consents.emergency.questionId='OTHER-QUESTION-ID';},
  x=>{x.consents.safety.sourceSubmissionId='OTHER-SUBMISSION';},
  x=>{delete x.consents.disclosure;}
 ]){
  const r=synthetic();change(r);
  const out=assess({records:[r]});safe(out);
  assert.equal(out.reasonCounts.REQUIRED_CONSENTS_MISSING,1);
 }
});
test('marketing false is a permitted separate opt-out',()=>{
 const r=assess({records:[synthetic()]});safe(r);
 assert.equal(r.reasonCounts.OPTIONAL_MARKETING_CONSENT_MISCLASSIFIED,0);
 const wrong=synthetic();wrong.consents.marketing.value='FALSE';
 const out=assess({records:[wrong]});safe(out);
 assert.equal(out.reasonCounts.OPTIONAL_MARKETING_CONSENT_MISCLASSIFIED,1);
});
test('same signature PNG SHA across three tests marks review, not forgery',()=>{
 const r=assess({records:[synthetic(1),synthetic(2),synthetic(3)]});safe(r);
 assert.equal(r.duplicateSignatureImageGroupCount,1);
 assert.equal(r.duplicateSignatureImageExtraCount,2);
 assert.equal(r.reasonCounts.SIGNATURE_IMAGE_DUPLICATE_REVIEW,3);
 assert.equal(r.duplicateSignatureAloneDoesNotProveForgery,true);
});
test('wrong form and duplicate submission IDs never approve',()=>{
 const a=synthetic(),b=synthetic();
 a.sourceFormId='PRzER1';
 const r=assess({records:[a,b]});safe(r);
 assert.equal(r.reasonCounts.SOURCE_FORM_UNVERIFIED,1);
 assert.equal(r.duplicateSubmissionIdCount,1);
 assert.equal(r.reasonCounts.SUBMISSION_ID_DUPLICATE,2);
});
test('current form block SHA cannot substitute for presented signed terms',()=>{
 const x=synthetic();x.terms.snapshotSource='CURRENT_FORM_BLOCKS_ONLY';
 const r=assess({records:[x]});safe(r);
 assert.equal(r.reasonCounts.CURRENT_FORM_ONLY_NOT_SUBMITTED_TERMS,1);
 assert.equal(r.currentBlocksHashNotAcceptedAsSubmittedTerms,true);
});
test('webhook HMAC alone is never archive, replay or legal signature proof',()=>{
 const x=synthetic();
 x.archive={};
 x.webhook.durableReplayLedgerVerified=false;
 x.signature.signerBindingVerified=false;
 const r=assess({records:[x]});safe(r);
 assert.equal(r.reasonCounts.WEBHOOK_REPLAY_NOT_PREVENTED,1);
 assert.equal(r.reasonCounts.ARCHIVE_RECEIPT_NOT_VERIFIED,1);
 assert.equal(r.reasonCounts.ARCHIVE_INTEGRITY_NOT_PROVEN,1);
 assert.equal(r.reasonCounts.SIGNER_BINDING_NOT_VERIFIED,1);
 assert.equal(r.webhookHmacVerified,false);
});
test('zero, oversized and wrong project batches cannot be summarized',()=>{
 for(const x of [{records:[]},{records:new Array(21).fill(synthetic())},
  {projectId:'PRODUCTION',records:[synthetic()]},
  {records:null},{records:'PRIVATE_CSV_CONTENT'}]){
  const r=assess(x);safe(r);
  assert.equal(r.reason,'DEV_EVIDENCE_BATCH_NOT_CONFIGURED');
 }
});
test('malformed records report only fixed category codes',()=>{
 const r=assess({records:[null,{},[],42]});safe(r);
 assert.equal(r.recordCount,4);
 assert.equal(r.reasonCounts.RECORD_INVALID,3);
 assert.equal(r.reasonCounts.SUBMISSION_ID_MISSING,1);
 assert.equal(Object.keys(r.reasonCounts).every(s=>SAFE_REASONS.includes(s)),true);
});
test('signature digest mismatch prevents implied immutable archive',()=>{
 const x=synthetic();x.archive.signatureSha256='c'.repeat(64);
 const r=assess({records:[x]});safe(r);
 assert.equal(r.reasonCounts.ARCHIVE_INTEGRITY_NOT_PROVEN,1);
});
test('unverified Sheets clipboard equality is not an authenticated source',()=>{
 const x=synthetic();x.sheet.authenticatedRead=false;
 const r=assess({records:[x]});safe(r);
 assert.equal(r.reasonCounts.SHEET_ROW_NOT_AUTHENTICATED,1);
});
test('no PII, signed URLs, full digests, submission IDs or signing keys in output',()=>{
 const r=assess({records:[synthetic()]});safe(r);
 assert.equal(r.noRawIdentifiersOrEvidenceEmitted,true);
 const json=JSON.stringify(r);
 assert.equal(json.includes('PRIVATE'),false);
});
