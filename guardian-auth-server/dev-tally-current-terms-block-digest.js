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
// The Tally API TEXT block schema documents payload.html. It may be richly
// marked up; do not inject spaces at every inline tag boundary, since doing
// so splits '제1조' and version/effective-date phrases. Only aggregate
// fixed-category diagnostics; never disclose actual form text or HTML.
function decodeBasicHtml(value){
 return value.replace(/&#(?:x([0-9a-fA-F]{1,6})|([0-9]{1,7}));/g,(_,hex,dec)=>{
  const n=parseInt(hex||dec,hex?16:10);
  return n>0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?
   String.fromCodePoint(n):' ';
 }).replace(/&nbsp;|&#160;/gi,' ')
 .replace(/&lt;/gi,'<').replace(/&gt;/gi,'>')
 .replace(/&amp;/gi,'&').replace(/&quot;/gi,'"');
}
function collectVisibleHtml(html){
 // Break block boundaries, but concatenate pieces of a word split by spans.
 // This is a heuristic (no browser layout, hidden styles or runtime logic).
 return decodeBasicHtml(html
  .replace(/<(?:br|hr)\b[^>]*\/?>/gi,' ')
  .replace(/<\/(?:p|div|h[1-6]|li|section|article|table|tr)>/gi,' ')
  .replace(/<[^>]*>/g,''))
  .replace(/\s+/g,' ').trim();
}
// Some Tally responses represent rich text as safeHTMLSchema:
 // [[visibleText, [[formatKey,formatValue],...]], ...].
 // Read tuple[0] ONLY. Never concatenate formatting attributes, URLs or
 // arbitrary objects into contract text. Keep it memory-only and heuristic.
function safeHtmlSchemaVisibleText(schema){
 if(!Array.isArray(schema)||schema.length>3000)return null;
 const pieces=[];let chars=0;
 for(const part of schema){
  if(!Array.isArray(part)||typeof part[0]!=='string'||
     part[0].length>100000||part.length<1||part.length>3)
   return null;
  chars+=part[0].length;
  if(chars>500000)return null;
  pieces.push(part[0]);
 }
 return Object.freeze({
  text:collectVisibleHtml(pieces.join('')),
  runCount:schema.length,
  originalCharacters:chars
 });
}

function textCandidates(blocks){
 const seen=new Set(),parts=[];
 const diagnostics={
  textBlockCount:0,textBlockHtmlStringCount:0,
  staticHtmlFieldCount:0,otherTextFieldsCount:0,
  textBlockEmptyHtmlCount:0,totalStaticHtmlChars:0,
  staticHtmlNumericEntityCount:0,
  safeHtmlSchemaBlockCount:0,safeHtmlSchemaRunCount:0,
  safeHtmlSchemaTextCharacters:0,safeHtmlSchemaInvalidCount:0
 };
 // Only known, non-answer presentation block fields.
 const candidateTypes=new Set(['TEXT','FORM_TITLE','TITLE','LABEL',
  'HEADING_1','HEADING_2','HEADING_3','PARAGRAPH']);
 for(const block of blocks){
  if(!candidateTypes.has(block.type))continue;
  if(block.type==='TEXT')diagnostics.textBlockCount++;
  const payload=block.payload;
  if(!payload||typeof payload!=='object'||Array.isArray(payload))continue;
  if(Object.prototype.hasOwnProperty.call(payload,'safeHTMLSchema')){
   const safe=safeHtmlSchemaVisibleText(payload.safeHTMLSchema);
   if(!safe)diagnostics.safeHtmlSchemaInvalidCount++;
   else{
    diagnostics.safeHtmlSchemaBlockCount++;
    diagnostics.safeHtmlSchemaRunCount+=safe.runCount;
    diagnostics.safeHtmlSchemaTextCharacters+=safe.originalCharacters;
    parts.push(safe.text);
   }
  }
  for(const field of ['html','text','title']){
   const value=payload[field];
   if(typeof value!=='string'||value.length>100000)continue;
   if(field==='html'){
    diagnostics.staticHtmlFieldCount++;
    if(block.type==='TEXT')diagnostics.textBlockHtmlStringCount++;
    if(!value.trim())diagnostics.textBlockEmptyHtmlCount++;
    if(/&#(?:x[0-9a-fA-F]+|[0-9]+);/i.test(value))
     diagnostics.staticHtmlNumericEntityCount++;
    diagnostics.totalStaticHtmlChars+=value.length;
    parts.push(collectVisibleHtml(value));
   }else{
    diagnostics.otherTextFieldsCount++;
    parts.push(decodeBasicHtml(value));
   }
  }
 }
 const joined=parts.join(' ').replace(/\s+/g,' ');
 // Question wording may reference the clause range without carrying
 // contract clauses; never infer 8 actual clauses from that phrase.
 const withoutRanges=joined.replace(/제\s*[1-8]\s*조\s*부터\s*제\s*[1-8]\s*조\s*까지/g,' ');
 const regex=/제\s*([1-8])\s*조(?!\s*부터)/g;
 for(const m of withoutRanges.matchAll(regex))seen.add(Number(m[1]));
 const versions=[];
 for(const mark of ['1.0','1.1']){
  const escaped=mark.replace('.','\\.');
  if(new RegExp('(?:v(?:ersion)?\\s*|버전\\s*)'+escaped,'i').test(joined))
   versions.push(mark);
 }
 const dateMention=/2026\s*[./-]\s*12\s*[./-]\s*07/.test(joined);
 return Object.freeze({
  ...diagnostics,
  possibleClauseNumbers:Object.freeze([...seen].sort((a,b)=>a-b)),
  currentVersionTextHints:Object.freeze(versions),
  expectedEffectiveDateMentionedInText:dateMention,
  textMarkersAreHeuristicOnly:true,
  actualTextOrHtmlOutput:false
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
