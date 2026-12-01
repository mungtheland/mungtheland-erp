'use strict';
// DEV-only read-only CURRENT Tally form block digest.
// It is NOT the 2026-11-29 published revision, a signer's displayed terms,
// a submission or an authenticated Tally webhook. No API response JSON saved.
const {createHash}=require('node:crypto');
const {FORM_ID,API_PATH,API_VERSION,PROJECT}=
 require('./dev-tally-form-metadata-readonly');
const EFFECTIVE_DATE='2026-12-07';
const MAX_BYTES=8*1024*1024;
const SAFE_UUID=/^[a-zA-Z0-9_-]{5,160}$/;
const MAX_BLOCKS=2500;
function blocked(reason,more={}){
 return Object.freeze({
  status:'NEEDS_REVIEW',reason,environment:'DEV',
  sourceFormId:FORM_ID,projectId:PROJECT,readOnly:true,writes:0,
  initialNewSpendBudgetKrw:0,productionFormUntouched:true,
  currentFormBlocksDigestObserved:false,
  historicalPublishedRevisionVerified:false,
  displayedTermsAtSubmissionVerified:false,
  termsEffectiveAtSubmission:false,
  submissionWebhookHmacVerified:false,
  archivedTermsOriginalVerified:false,
  immutableEvidenceStoreVerified:false,
  contractSignedVerified:false,erpApproved:false,paymentEligible:false,
  passIssuable:false,deploymentAllowed:false,...more
 });
}
function sortedReplacer(_,v){
 if(!v||typeof v!=='object'||Array.isArray(v))return v;
 return Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]]));
}
function textCandidates(blocks){
 const seen=new Set();
 const words=[];
 for(const block of blocks){
  // Narrow to Tally static content, never responses, user accounts or
  // names. A question label mentioning "제1조부터 제8조까지" is NOT the terms.
  const payload=block.payload;
  if(!payload||typeof payload!=='object'||Array.isArray(payload))continue;
  for(const field of ['html','text','title']){
   const v=payload[field];
   if(typeof v!=='string'||v.length>100000)continue;
   words.push(v);
  }
 }
 const joined=words.join(' ').replace(/<[^>]*>/g,' ').replace(/&nbsp;/g,' ')
  .replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&')
  .replace(/\s+/g,' ');
 // Consent wording ("제1조부터 제8조까지") is a range mention,
 // not proof the actual clause text is displayed. Remove the whole range.
 const withoutRanges=joined.replace(/제\s*[1-8]\s*조\s*부터\s*제\s*[1-8]\s*조\s*까지/g,'');
 const regex=/제\s*([1-8])\s*조(?!\s*부터)/g;
 for(const m of withoutRanges.matchAll(regex))seen.add(Number(m[1]));
 const versions=[];
 for(const mark of ['1.0','1.1']){
  if(new RegExp('(?:v|버전\\s*|version\\s*)'+mark.replace('.','\\.'),'i')
      .test(joined))versions.push(mark);
 }
 const dateMention=joined.includes('2026.12.07')||
  joined.includes('2026-12-07')||
  joined.includes('2026/12/07');
 return Object.freeze({
  possibleClauseNumbers:Object.freeze([...seen].sort((a,b)=>a-b)),
  currentVersionTextHints:Object.freeze(versions),
  expectedEffectiveDateMentionedInText:dateMention,
  textMarkersAreHeuristicOnly:true
 });
}
function inspectDevCurrentFormTerms(raw){
 if(FORM_ID!=='OQGrdk'||!raw||typeof raw!=='object'||
    Array.isArray(raw))return blocked('DEV_TERMS_CURRENT_FORM_RESPONSE_INVALID');
 const form=raw.data&&typeof raw.data==='object'&&!Array.isArray(raw.data)&&
  Array.isArray(raw.data.blocks)?raw.data:raw;
 if((form.id||form.formId)!==FORM_ID||
    !Array.isArray(form.blocks)||!form.blocks.length||
    form.blocks.length>MAX_BLOCKS)
  return blocked('DEV_TERMS_CURRENT_FORM_ID_OR_BLOCKS_INVALID');
 const uuids=new Set();
 for(const block of form.blocks){
  if(!block||typeof block!=='object'||Array.isArray(block)||
     typeof block.type!=='string'||!block.type||block.type.length>80||
     !SAFE_UUID.test(block.uuid||'')||uuids.has(block.uuid)||
     (block.payload!==undefined&&
       (!block.payload||typeof block.payload!=='object'||
        Array.isArray(block.payload))))
   return blocked('DEV_TERMS_BLOCKS_NOT_VALIDATED');
  uuids.add(block.uuid);
 }
 let canonical;
 try{canonical=JSON.stringify(form.blocks,sortedReplacer);}
 catch(_){return blocked('DEV_TERMS_CANONICALIZATION_FAILED');}
 if(!canonical||Buffer.byteLength(canonical,'utf8')>MAX_BYTES)
  return blocked('DEV_TERMS_BLOCKS_TOO_LARGE');
 const hash=createHash('sha256').update(canonical,'utf8').digest('hex');
 const hints=textCandidates(form.blocks);
 return blocked('DEV_CURRENT_FORM_BLOCKS_DIGEST_ONLY',{
  currentFormBlocksDigestObserved:true,
  currentFormBlockCount:form.blocks.length,
  currentFormBlocksSha256:hash,
  currentFormUpdatedAt:
   typeof form.updatedAt==='string'&&
   /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d/.test(form.updatedAt)?
    form.updatedAt:null,
  ...hints,
  // A GET of current blocks has NO publish/revision history or
  // submission-time display attestation, even with an "updatedAt" timestamp.
  currentSourceIsNotHistoricalVersion:true,
  expectedEffectiveDate:EFFECTIVE_DATE,
  noUserResponsesRead:true,
  filesWritten:0
 });
}
async function inspectDevCurrentFormWithGet({get,apiKey,projectId=PROJECT}={}){
 if(projectId!==PROJECT||typeof get!=='function'||
    typeof apiKey!=='string'||apiKey.length<12||
    apiKey.length>4096||/[\r\n]/.test(apiKey))
  return blocked('DEV_TERMS_API_KEY_OR_GET_NOT_CONFIGURED');
 let response;
 try{
  response=await get({method:'GET',hostname:'api.tally.so',path:API_PATH,
   headers:Object.freeze({
    Authorization:'Bearer '+apiKey,
    'tally-version':API_VERSION,Accept:'application/json'
   })});
 }catch(_){return blocked('DEV_TERMS_GET_UNAVAILABLE');}
 if(!response||!Number.isInteger(response.statusCode)||
    response.statusCode<100||response.statusCode>599)
  return blocked('DEV_TERMS_GET_HTTP_INVALID');
 if(response.statusCode!==200)
  return blocked('DEV_TERMS_GET_HTTP_ERROR',{httpStatus:response.statusCode});
 if(typeof response.body!=='string'||!response.body||
    Buffer.byteLength(response.body,'utf8')>MAX_BYTES)
  return blocked('DEV_TERMS_GET_BODY_UNAVAILABLE');
 try{return inspectDevCurrentFormTerms(JSON.parse(response.body));}
 catch(_){return blocked('DEV_TERMS_CURRENT_FORM_RESPONSE_INVALID');}
}
module.exports={FORM_ID,API_PATH,API_VERSION,PROJECT,
 inspectDevCurrentFormTerms,inspectDevCurrentFormWithGet};
