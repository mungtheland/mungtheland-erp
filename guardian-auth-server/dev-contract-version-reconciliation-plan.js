'use strict';
// DEV only: compare a checked-in PUBLIC observation of v1.0 with a proposed
// v1.1 text candidate. Neither source establishes what a user actually saw.
// Does not approve, sign, copy, alter, or bind a contract to any submission.
// No cloud resources, local files, Tally access, or payment/pass issuance.
const {createHash}=require('node:crypto');
const {auditDevContractZeroSpendObservation}=
 require('./dev-contract-zero-spend-evidence-audit');
const {DEFAULT_CONTRACT_TARGET}=require('./admission-intake');
const MAX_BYTES=256*1024;
const PROJECT='mungtheland-guardian-test';
const SOURCE_SLUG='OQGrdk';
const DIGEST=b=>createHash('sha256').update(b).digest('hex');
const report=(reason,details={})=>Object.freeze({
 status:'NEEDS_REVIEW',reason,environment:'DEV',projectId:PROJECT,
 initialNewSpendBudgetKrw:0,additionalInfrastructureProvisioned:false,
 deploymentAllowed:false,readOnly:true,writes:0,
 currentObservedFormVersion:'1.0',erpConfiguredVersion:'1.1',
 proposedTextApproved:false,submissionTimeDisplayedTermsVerified:false,
 signerIdentityVerified:false,contractSignedVerified:false,
 erpApproved:false,paymentEligible:false,passIssuable:false,
 historicalSubmissionReclassified:false,...details
});
function normalizedText(source,requireFirstHeading){
 let text;
 if(Buffer.isBuffer(source)){
  if(source.length===0||source.length>MAX_BYTES)return null;
  text=source.toString('utf8');
  if(!Buffer.from(text,'utf8').equals(source))return null;
 }else if(typeof source==='string'){
  if(!source||Buffer.byteLength(source,'utf8')>MAX_BYTES)return null;
  text=source;
 }else return null;
 text=text.replace(/\r\n/g,'\n');
 if(requireFirstHeading&&!text.startsWith('## 제1조 ('))return null;
 return text;
}
function articles(source,requireFirstHeading){
 const text=normalizedText(source,requireFirstHeading);
 if(!text)return null;
 const headings=[...text.matchAll(/^## 제(\d+)조 \(([^\n]+)\)$/gm)];
 if(headings.length!==8||headings.some((h,i)=>Number(h[1])!==i+1))
  return null;
 const cut=requireFirstHeading?text.length:
  (text.indexOf('\n---',headings[7].index)>-1?
   text.indexOf('\n---',headings[7].index):text.length);
 const result=[];
 for(let i=0;i<8;i++){
  const start=headings[i].index;
  const stop=i<7?headings[i+1].index:cut;
  let segment=text.slice(start,stop).replace(/\n+$/,'');
  if(segment.length<25)return null;
  result.push(Object.freeze({article:i+1,sha256:DIGEST(Buffer.from(segment,'utf8'))}));
 }
 return result;
}
function assessDevContractVersionReconciliation({
 observationMarkdown,proposedV11Terms=null,proposedVersion='1.1',
 proposedEffectiveDate='2026-12-07',initialNewSpendBudgetKrw=0
}={}){
 if(initialNewSpendBudgetKrw!==0)
  return report('DEV_VERSION_RECONCILIATION_BUDGET_NOT_ZERO');
 // The public observation is explicitly NOT trusted historic acceptance proof.
 const observed=auditDevContractZeroSpendObservation({
  observationMarkdown,initialNewSpendBudgetKrw:0,
  historicalSubmissionDate:'2026-12-01'
 });
 if(observed.reason!=='DEV_PUBLIC_OBSERVED_CONTRACT_VERSION_DRIFT'||
  observed.observedVersion!=='1.0'||
  observed.codeVersion!==DEFAULT_CONTRACT_TARGET.version||
  observed.observedEffectiveDate!=='2026-12-07'||
  observed.codeEffectiveDate!==DEFAULT_CONTRACT_TARGET.effectiveDate||
  observed.observedArticleCount!==8||
  observed.referenceDigestIsActualAcceptedTermsProof!==false)
  return report('DEV_V10_REFERENCE_NOT_VERIFIED');
 const oldArticles=articles(observationMarkdown,false);
 if(!oldArticles)return report('DEV_V10_REFERENCE_ARTICLES_INVALID');
 const evidence={
  observedArticleCount:8,
  observedArticleHashes:oldArticles.map(x=>x.sha256),
  v10ObservationOnly:true,
  v11ExactTextAvailable:false,
  historical2026Dec01SubmissionBlocked:true,
  proposalComparisonOnly:false
 };
 if(proposedV11Terms===null||proposedV11Terms===undefined)
  return report('DEV_V11_EXACT_TEXT_NOT_AVAILABLE',evidence);
 if(proposedVersion!=='1.1'||proposedEffectiveDate!=='2026-12-07')
  return report('DEV_V11_PROPOSAL_VERSION_OR_DATE_UNVERIFIED',evidence);
 const newArticles=articles(proposedV11Terms,true);
 if(!newArticles)return report('DEV_V11_PROPOSED_ARTICLES_INVALID',evidence);
 const changed=oldArticles.filter((x,i)=>x.sha256!==newArticles[i].sha256)
  .map(x=>x.article);
 return report(changed.length?
  'DEV_V11_PROPOSAL_ARTICLE_DIFFERENCES_REVIEW_REQUIRED':
  'DEV_V11_PROPOSAL_ARTICLES_MATCH_BUT_UNAPPROVED',{
   ...evidence,v11ExactTextAvailable:true,proposalComparisonOnly:true,
   proposedArticleCount:8,
   proposedArticleHashes:newArticles.map(x=>x.sha256),
   changedArticleNumbers:changed,
   observedAndProposedArticleTextMatches:changed.length===0
  });
}
module.exports={PROJECT,SOURCE_SLUG,MAX_BYTES,
 assessDevContractVersionReconciliation};
