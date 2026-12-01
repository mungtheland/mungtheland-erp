'use strict';
// 0-KRW new-spend DEV contract evidence audit. Reads a checked-in public-form
// observation note and code target only. It NEVER authenticates any Tally
// submission, infers historical displayed terms, reads signatures or writes data.
// This is NOT a signature verification, approval registry, or legal sufficiency test.
const {createHash}=require('node:crypto');
const {DEFAULT_CONTRACT_TARGET}=require('./admission-intake');
const {assessDevContractVersionObservation}=require('./dev-contract-version-observation');
const PROJECT='mungtheland-guardian-test';
const SOURCE_SLUG='OQGrdk';
const INITIAL_NEW_SPEND_KRW=0;
const MAX_SOURCE_BYTES=256*1024;
const REQUIRED_EVIDENCE=Object.freeze([
 'INDEPENDENTLY_APPROVED_EXACT_TERMS_BYTES_AND_VERSION',
 'SUBMISSION_TIME_DISPLAYED_CONTRACT_TEXT_PROVENANCE',
 'SUBMISSION_TIME_FIVE_CONSENT_PROMPTS_AND_SELECTIONS',
 'ORIGINAL_SIGNATURE_IMAGE_BYTES_AND_BINDING',
 'SUBMISSION_FORM_REVISION_AND_PROVIDER_AUTHENTICATION',
 'SIGNER_IDENTITY_AND_CONTRACT_COPY_DELIVERY'
]);
function result(reason,additional={}){
 return Object.freeze({
  status:'NEEDS_REVIEW',reason,environment:'DEV',projectId:PROJECT,
  initialNewSpendBudgetKrw:INITIAL_NEW_SPEND_KRW,
  additionalInfrastructureProvisioned:false,
  paidCloudEnabled:false,
  deploymentAllowed:false,
  readOnly:true,writes:0,
  sourceIsCheckedInObservationOnly:true,
  observedTermsApproved:false,approvedVersionPinned:false,
  originalDisplayedTermsVerified:false,signatureOriginalVerified:false,
  signerIdentityVerified:false,contractSignedVerified:false,
  erpApproved:false,paymentEligible:false,passIssuable:false,
  missingIndependentEvidence:REQUIRED_EVIDENCE,
  ...additional
 });
}
const validDate=value=>{
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
 const n=Date.parse(value+'T00:00:00Z');
 return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===value;
};
function meta(source,label){
 const safe=label.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
 const regex=new RegExp('^-\\s*\\*\\*'+safe+':\\*\\*\\s*(.*?)\\s*$','m');
 return regex.exec(source)?.[1]||null;
}
function extractArticles(source){
 const headings=[...source.matchAll(/^## 제(\d+)조 \(([^\n]+)\)$/gm)];
 if(headings.length!==8||headings.some((h,i)=>Number(h[1])!==i+1))
  return null;
 const start=headings[0].index;
 const tail=source.slice(start);
 const end=/^---\s*$/m.exec(tail);
 const text=(end?tail.slice(0,end.index):tail).trimEnd();
 if(text.length<500||text.length>MAX_SOURCE_BYTES)return null;
 return Buffer.from(text,'utf8');
}
function auditDevContractZeroSpendObservation({
 observationMarkdown,contractTarget=DEFAULT_CONTRACT_TARGET,
 historicalSubmissionDate='2026-12-01',initialNewSpendBudgetKrw=0
}={}){
 if(initialNewSpendBudgetKrw!==0)
  return result('DEV_INITIAL_BUDGET_MUST_REMAIN_ZERO');
 if(typeof observationMarkdown!=='string'||
    !observationMarkdown.trim()||
    Buffer.byteLength(observationMarkdown,'utf8')>MAX_SOURCE_BYTES)
  return result('DEV_PUBLIC_OBSERVATION_SOURCE_INVALID');
 const normalized=observationMarkdown.replace(/\r\n/g,'\n');
 if(meta(normalized,'출처')!=='https://tally.so/r/'+SOURCE_SLUG)
  return result('DEV_PUBLIC_OBSERVATION_FORM_MISMATCH');
 const rawVersion=meta(normalized,'화면 표시 계약 버전');
 const observedVersion=/^\*\*(\d+\.\d+)\*\*$/.exec(rawVersion||'')?.[1];
 const rawDate=meta(normalized,'화면 표시 시행일');
 const dotted=/^\*\*(\d{4})\.(\d{2})\.(\d{2})\*\*$/.exec(rawDate||'');
 const effectiveDate=dotted?[dotted[1],dotted[2],dotted[3]].join('-'):null;
 const observedAt=meta(normalized,'관찰일')?.match(/^(\d{4}-\d{2}-\d{2})\b/)?.[1];
 if(!observedVersion||!validDate(effectiveDate)||
    !validDate(observedAt)||!validDate(historicalSubmissionDate)||
    typeof contractTarget?.version!=='string'||
    !/^\d+\.\d+$/.test(contractTarget.version)||
    !validDate(contractTarget.effectiveDate))
  return result('DEV_PUBLIC_OBSERVATION_METADATA_INVALID');
 const articleBytes=extractArticles(normalized);
 if(!articleBytes)return result('DEV_PUBLIC_OBSERVATION_ARTICLES_INCOMPLETE');
 const observation=assessDevContractVersionObservation({
  environment:'DEV',observedFormVersion:observedVersion,
  codeContractVersion:contractTarget.version,
  observedFormEffectiveDate:effectiveDate,
  submissionDate:historicalSubmissionDate
 });
 if(observation.status!=='NEEDS_REVIEW'||observation.readOnly!==true||
    observation.writes!==0||observation.contractSignedVerified!==false)
  return result('DEV_PUBLIC_OBSERVATION_VERSION_AUDIT_UNTRUSTED');
 const evidence={
  observedVersion,codeVersion:contractTarget.version,
  observedEffectiveDate:effectiveDate,
  codeEffectiveDate:contractTarget.effectiveDate,
  observationDate:observedAt,
  historicalSubmissionDate,
  publicFormCodeVersionMatch:observedVersion===contractTarget.version,
  publicFormCodeEffectiveDateMatch:effectiveDate===contractTarget.effectiveDate,
  historicalSubmissionPredatesObservedEffectiveDate:
   historicalSubmissionDate<effectiveDate,
  observedArticleCount:8,
  observedReferenceArticlesSha256:
   createHash('sha256').update(articleBytes).digest('hex'),
  referenceDigestIsActualAcceptedTermsProof:false
 };
 // A matching text/version from a present-day note cannot retrospectively
 // establish what was displayed to a specific historical submitter.
 if(!evidence.publicFormCodeVersionMatch)
  return result('DEV_PUBLIC_OBSERVED_CONTRACT_VERSION_DRIFT',evidence);
 if(!evidence.publicFormCodeEffectiveDateMatch)
  return result('DEV_PUBLIC_OBSERVED_CONTRACT_EFFECTIVE_DATE_DRIFT',evidence);
 if(evidence.historicalSubmissionPredatesObservedEffectiveDate)
  return result('DEV_HISTORICAL_SUBMISSION_PREDATES_TERMS_EFFECTIVE_DATE',evidence);
 return result('DEV_PUBLIC_OBSERVATION_NOT_SUBMISSION_PROOF',evidence);
}
module.exports={PROJECT,SOURCE_SLUG,INITIAL_NEW_SPEND_KRW,
 REQUIRED_EVIDENCE,auditDevContractZeroSpendObservation};
