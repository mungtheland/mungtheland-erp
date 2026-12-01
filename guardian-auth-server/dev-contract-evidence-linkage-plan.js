'use strict';
// DEV-only PURE evidence-linkage PLAN. No endpoint, filesystem, Sheets write,
// Tally mutation, approval, payment, issuance or deployment.
// Callers supply in-memory facts. Their flags are UNTRUSTED CLAIMS and this
// helper NEVER upgrades any claim into legally verified contract evidence.
// Only fixed enums/counts leave this module: NEVER IDs, names, URLs, hashes,
// signer/signature bytes, webhook secrets or contract text.
const {FORM_ID,PINS}=require('./dev-tally-current-question-pins');
const PROJECT='mungtheland-guardian-test';
const EFFECTIVE_DATE='2026-12-07';
const CONSENTS=Object.freeze(['contract','safety','disclosure','emergency','privacy']);
const SHA=/^[a-f0-9]{64}$/;
const ID=/^[A-Za-z0-9._:-]{4,160}$/;
const ISO=/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/;
const SAFE_REASONS=Object.freeze([
 'SOURCE_FORM_UNVERIFIED','SUBMISSION_ID_MISSING',
 'SUBMISSION_TIMESTAMP_UNVERIFIED','PRE_EFFECTIVE_TEST_SUBMISSION',
 'CONTRACT_VERSION_UNVERIFIED','CURRENT_FORM_ONLY_NOT_SUBMITTED_TERMS',
 'CONTRACT_ORIGINAL_MISSING','CONTRACT_DIGEST_INVALID',
 'CLAUSES_MISSING','REQUIRED_CONSENTS_MISSING',
 'OPTIONAL_MARKETING_CONSENT_MISCLASSIFIED',
 'SIGNATURE_ORIGINAL_MISSING','SIGNATURE_HASH_INVALID',
 'SIGNER_BINDING_NOT_VERIFIED','WEBHOOK_PROVIDER_HMAC_NOT_VERIFIED',
 'WEBHOOK_REPLAY_NOT_PREVENTED','SHEET_ROW_NOT_AUTHENTICATED',
 'ARCHIVE_RECEIPT_NOT_VERIFIED','ARCHIVE_INTEGRITY_NOT_PROVEN',
 'HISTORICAL_PUBLISH_NOT_VERIFIED','SIGNATURE_IMAGE_DUPLICATE_REVIEW',
 'SUBMISSION_ID_DUPLICATE','RECORD_INVALID'
]);
function result(reason,extra={}){
 return Object.freeze({
  status:'NEEDS_REVIEW',reason,environment:'DEV',projectId:PROJECT,
  sourceFormId:FORM_ID,readOnly:true,writes:0,initialNewSpendBudgetKrw:0,
  legacyTestPromotedToContract:false,
  evidenceEnvelopePersisted:false,archivesWritten:0,
  historicalPublishVerified:false,termsDisplayedAtSubmissionVerified:false,
  webhookHmacVerified:false,sourceRecordImmutable:false,
  signedOriginalArchived:false,contractSignedVerified:false,
  erpApproved:false,paymentEligible:false,passIssuable:false,
  deploymentAllowed:false,...extra
 });
}
function validTime(v){
 return typeof v==='string'&&ISO.test(v)&&Number.isFinite(Date.parse(v))&&
  new Date(v).toISOString().slice(0,19)===v.slice(0,19);
}
function validDay(v){
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;
 const t=Date.parse(v+'T00:00:00Z');
 return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===v;
}
const obj=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
const reasonSort=rs=>Object.freeze(SAFE_REASONS.filter(x=>rs.has(x)));
const bool=x=>x===true;
function assessSingleDevEvidence(record){
 const reasons=new Set();
 if(!obj(record)){
  reasons.add('RECORD_INVALID');
  return Object.freeze({reasons:reasonSort(reasons),signatureHash:null,
   submissionId:null});
 }
 if(record.sourceFormId!==FORM_ID)reasons.add('SOURCE_FORM_UNVERIFIED');
 const id=record.submissionId;
 if(typeof id!=='string'||!ID.test(id))
  reasons.add('SUBMISSION_ID_MISSING');
 const validSubmitted=validTime(record.submittedAt);
 if(!validSubmitted)reasons.add('SUBMISSION_TIMESTAMP_UNVERIFIED');
 // Critical: Dec 7 local KST midnight => 2026-12-06T15:00:00Z.
 // Timezone aware, not naive 2026-12-07T00:00Z.
 if(validSubmitted&&Date.parse(record.submittedAt)<
    Date.parse('2026-12-06T15:00:00.000Z'))
  reasons.add('PRE_EFFECTIVE_TEST_SUBMISSION');
 const terms=record.terms;
 if(!obj(terms)||terms.version!=='1.1'||
    terms.effectiveDate!==EFFECTIVE_DATE||
    !validDay(terms.effectiveDate))
  reasons.add('CONTRACT_VERSION_UNVERIFIED');
 if(!obj(terms)||terms.snapshotSource!=='SUBMISSION_TIME_PRESENTED_TERMS')
  reasons.add('CURRENT_FORM_ONLY_NOT_SUBMITTED_TERMS');
 if(!obj(terms)||!bool(terms.originalCaptured))
  reasons.add('CONTRACT_ORIGINAL_MISSING');
 if(!obj(terms)||typeof terms.sha256!=='string'||!SHA.test(terms.sha256))
  reasons.add('CONTRACT_DIGEST_INVALID');
 if(!obj(terms)||!Array.isArray(terms.clauseNumbers)||
  terms.clauseNumbers.length!==8||
  ![1,2,3,4,5,6,7,8].every(n=>terms.clauseNumbers.includes(n)))
  reasons.add('CLAUSES_MISSING');
 // Critical: consent truth must be verified using the pinned question ID
 // AND tied to this exact authenticated source submission. These are
 // requirements only, not proof of actual provider authentication.
 const consent=record.consents;
 if(!obj(consent)||CONSENTS.some(name=>!obj(consent[name])||
    consent[name].questionId!==PINS[name].questionId||
    consent[name].value!==true||
    consent[name].sourceSubmissionId!==id))
  reasons.add('REQUIRED_CONSENTS_MISSING');
 const marketing=consent?.marketing;
 if(marketing&&(!obj(marketing)||
    marketing.questionId!==PINS.marketing.questionId||
    typeof marketing.value!=='boolean'||marketing.sourceSubmissionId!==id))
  reasons.add('OPTIONAL_MARKETING_CONSENT_MISCLASSIFIED');
 // Marketing false is a valid opt-out; it MUST NOT prevent service contract
 // independently from other proof, nor be silently coerced to true.
 const sig=record.signature;
 if(!obj(sig)||sig.mimeType!=='image/png'||!bool(sig.originalBytesObserved)||
   !Number.isInteger(sig.byteLength)||sig.byteLength<=8||
   sig.byteLength>5*1024*1024)
  reasons.add('SIGNATURE_ORIGINAL_MISSING');
 if(!obj(sig)||!SHA.test(sig.sha256||''))
  reasons.add('SIGNATURE_HASH_INVALID');
 if(!obj(sig)||sig.sourceQuestionId!==PINS.signature.questionId||
    sig.sourceSubmissionId!==id||!bool(sig.signerBindingVerified))
  reasons.add('SIGNER_BINDING_NOT_VERIFIED');
 const webhook=record.webhook;
 if(!obj(webhook)||!bool(webhook.providerHmacVerified)||
    webhook.sourceSubmissionId!==id||!ID.test(webhook.eventId||''))
  reasons.add('WEBHOOK_PROVIDER_HMAC_NOT_VERIFIED');
 if(!obj(webhook)||!bool(webhook.durableReplayLedgerVerified))
  reasons.add('WEBHOOK_REPLAY_NOT_PREVENTED');
 if(!obj(record.sheet)||!bool(record.sheet.authenticatedRead)||
    record.sheet.submissionId!==id)
  reasons.add('SHEET_ROW_NOT_AUTHENTICATED');
 if(!obj(record.archive)||!bool(record.archive.receiptVerified)||
    record.archive.submissionId!==id)
  reasons.add('ARCHIVE_RECEIPT_NOT_VERIFIED');
 if(!obj(record.archive)||!bool(record.archive.durableAndTamperEvident)||
    record.archive.termsSha256!==terms?.sha256||
    record.archive.signatureSha256!==sig?.sha256)
  reasons.add('ARCHIVE_INTEGRITY_NOT_PROVEN');
 if(!obj(terms)||!bool(terms.publishedVersionAtSubmissionVerified))
  reasons.add('HISTORICAL_PUBLISH_NOT_VERIFIED');
 return Object.freeze({reasons:reasonSort(reasons),
  // ephemeral only; NEVER return this outside the batch function
  signatureHash:typeof sig?.sha256==='string'&&SHA.test(sig.sha256)?
   sig.sha256:null,
  submissionId:typeof id==='string'&&ID.test(id)?id:null});
}
function assessDevEvidenceBatch({projectId=PROJECT,records}={}){
 if(projectId!==PROJECT||FORM_ID!=='OQGrdk'||
   !Array.isArray(records)||records.length<1||records.length>20)
  return result('DEV_EVIDENCE_BATCH_NOT_CONFIGURED');
 const all=records.map(assessSingleDevEvidence);
 const signatures=new Map(),ids=new Set();
 let repeatedSubmissionIdCount=0;
 for(const rec of all){
  if(rec.submissionId){
   if(ids.has(rec.submissionId))repeatedSubmissionIdCount++;
   else ids.add(rec.submissionId);
  }
  if(rec.signatureHash)signatures.set(rec.signatureHash,
    (signatures.get(rec.signatureHash)||0)+1);
 }
 const duplicatedSignatures=[...signatures.values()].filter(n=>n>1);
 const repeatedSignatureImageCount=duplicatedSignatures
  .reduce((sum,n)=>sum+n-1,0);
 const reasonCounts=Object.fromEntries(SAFE_REASONS.map(r=>[r,0]));
 const issueCounts=[];
 for(const rec of all){
  const rs=new Set(rec.reasons);
  if(repeatedSubmissionIdCount)rs.add('SUBMISSION_ID_DUPLICATE');
  if(rec.signatureHash&&signatures.get(rec.signatureHash)>1)
   rs.add('SIGNATURE_IMAGE_DUPLICATE_REVIEW');
  const sorted=reasonSort(rs);
  issueCounts.push(sorted.length);
  for(const reason of sorted)reasonCounts[reason]++;
 }
 // NEVER release per-record reasons, names, IDs, hashes, time or raw values.
 return result('DEV_EVIDENCE_BUNDLE_DESIGN_ONLY',{
  recordCount:records.length,
  recordWithUnsatisfiedClaimRequirementsCount:
   issueCounts.filter(n=>n>0).length,
  allClaimChecksPassingStillNeedsIndependentVerification:true,
  upstreamClaimsAuthenticated:false,
  reasonCounts:Object.freeze(reasonCounts),
  duplicateSignatureImageGroupCount:duplicatedSignatures.length,
  duplicateSignatureImageExtraCount:repeatedSignatureImageCount,
  duplicateSignatureAloneDoesNotProveForgery:true,
  duplicateSubmissionIdCount:repeatedSubmissionIdCount,
  expectedSignedContractVersion:'1.1',
  expectedEffectiveDate:EFFECTIVE_DATE,
  currentBlocksHashNotAcceptedAsSubmittedTerms:true,
  countsDoNotConferProviderAuthentication:true,
  actualProductionReleaseGateNotConnected:true,
  noRawIdentifiersOrEvidenceEmitted:true
 });
}
module.exports={FORM_ID,PROJECT,EFFECTIVE_DATE,CONSENTS,SAFE_REASONS,
 assessDevEvidenceBatch};
