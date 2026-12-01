'use strict';
// DEV 2026-11-29 signatures: one-time read-only in-memory Tally file inspection.
// No signature content, URLs, hashes, names, submission IDs or API tokens
// appear in the report. Never claims immutable custody or contract approval.
const {createHash}=require('node:crypto');
const {FORM_ID,PINS}=require('./dev-tally-current-question-pins');
const {API_PATH,API_VERSION}=require('./dev-tally-rest-submission-ids-readonly');
const TEST_DAY_START=Date.parse('2026-11-28T15:00:00.000Z');
const TEST_DAY_END=Date.parse('2026-11-29T15:00:00.000Z');
const MAX_IMAGE_BYTES=3*1024*1024;
function result(reason,summary={}){
 return Object.freeze({
  status:'NEEDS_REVIEW',reason,environment:'DEV',sourceFormId:FORM_ID,
  readOnly:true,writes:0,initialNewSpendBudgetKrw:0,
  signatureFileBytesReadable:false,signatureImageMagicVerified:false,
  originalImmutableArchiveVerified:false,submissionTimeTermsVerified:false,
  webhookHmacVerified:false,sourceRecordImmutable:false,
  contractSignedVerified:false,erpApproved:false,paymentEligible:false,
  passIssuable:false,deploymentAllowed:false,...summary
 });
}
function secureTallyFileUrl(value){
 if(typeof value!=='string'||value.length>8192)return false;
 try{
  const url=new URL(value);
  if(url.protocol!=='https:'||url.hostname!=='storage.tally.so'||
     url.username||url.password||url.port||url.hash||
     !url.pathname.startsWith('/private/'))return false;
  for(const param of ['id','accessToken','signature']){
   if(url.searchParams.getAll(param).length!==1||
      !url.searchParams.get(param))return false;
  }
  return true;
 }catch(_){return false;}
}
function imageMime(bytes){
 if(!Buffer.isBuffer(bytes)||bytes.length<12||bytes.length>MAX_IMAGE_BYTES)
  return null;
 if(bytes.subarray(0,8).equals(Buffer.from([
   137,80,78,71,13,10,26,10])))return 'image/png';
 if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)
  return 'image/jpeg';
 if(bytes.subarray(0,4).toString('ascii')==='RIFF'&&
    bytes.subarray(8,12).toString('ascii')==='WEBP')
  return 'image/webp';
 return null;
}
// Tally REST response.answer is documented as a string, but a signature
// can be represented as a direct URL or serialized file metadata. Tally's
// webhook example carries SIGNATURE value as [{id,name,url,mimeType,size}].
// Accept only one explicitly valid URL, never arbitrary HTML/text or unknown
// hosts; formattedAnswer is diagnostic-only and is NOT a trusted fallback.
function safeUrlFailureKind(value){
 if(typeof value!=='string'||value.length>8192)return 'LINK_NOT_STRING_OR_OVERSIZED';
 try{
  const u=new URL(value);
  if(u.protocol!=='https:')return 'LINK_NOT_HTTPS';
  if(u.hostname!=='storage.tally.so')return 'LINK_HOST_NOT_ALLOWLISTED';
  if(u.username||u.password||u.port||u.hash)return 'LINK_EMBEDDED_CREDENTIALS_OR_FRAGMENT';
  if(!u.pathname.startsWith('/private/'))return 'LINK_PATH_NOT_PRIVATE';
  if(['id','accessToken','signature'].some(k=>
   u.searchParams.getAll(k).length!==1||!u.searchParams.get(k)))
   return 'LINK_REQUIRED_PARAMS_INVALID';
  return 'LINK_OTHER_INVALID';
 }catch(_){return 'LINK_MALFORMED';}
}
function parseSignatureAnswer(answer){
 let input=answer,shape='unknown';
 if(typeof input==='string'){
  if(secureTallyFileUrl(input))return {url:input,shape:'DIRECT_URL'};
  if(input.length>32768)return {url:null,shape:'OVERSIZED_STRING'};
  const trimmed=input.trim();
  if(!/^[\[{" ]/.test(trimmed)||!['[','{','"'].includes(trimmed[0]))
   return {url:null,shape:'OTHER_STRING'};
  try{input=JSON.parse(trimmed);}
  catch(_){return {url:null,shape:'INVALID_JSON_STRING'};}
  shape='JSON_';
 }
 if(Array.isArray(input)){
  shape+='ARRAY';
  if(input.length!==1)return {url:null,shape:'NOT_SINGLE_FILE_ARRAY'};
  input=input[0];
 }
 if(input&&typeof input==='object'&&!Array.isArray(input)){
  shape=shape?shape+'OBJECT':'OBJECT';
  input=input.url;
 }
 if(typeof input==='string'){
  if(secureTallyFileUrl(input))
   return {url:input,shape:shape||'DIRECT_URL'};
  return {url:null,shape:'URL_INVALID_'+safeUrlFailureKind(input)};
 }
 return {url:null,shape:'UNSUPPORTED_ANSWER_STRUCTURE'};
}
function inspectTestSignatureLinks(body){
 const summary={observedSubmissionCount:0,
  signatureResponsesFound:0,acceptedReferences:0,
  formattedAnswerSafeUrlCount:0,answerShapes:{}};
 const problem=(reason)=>({links:null,summary:{...summary,failureClass:reason}});
 if(!body||typeof body!=='object'||Array.isArray(body)||
    body.page!==1||body.hasMore!==false||
    !Array.isArray(body.submissions)||body.submissions.length!==12)
  return problem('INVALID_PAGE_OR_ROW_COUNT');
 const ids=new Set(),urls=new Set(),links=[];
 for(const record of body.submissions){
  summary.observedSubmissionCount++;
  if(!record||record.formId!==FORM_ID||record.isCompleted!==true||
    typeof record.id!=='string'||!record.id||ids.has(record.id)||
    typeof record.submittedAt!=='string'||!Array.isArray(record.responses))
   return problem('INVALID_SUBMISSION_METADATA');
  const t=Date.parse(record.submittedAt);
  if(!Number.isFinite(t)||t<TEST_DAY_START||t>=TEST_DAY_END)
   return problem('WRONG_SUBMISSION_DATE');
  ids.add(record.id);
  const found=record.responses.filter(r=>r&&
    r.questionId===PINS.signature.questionId);
  if(found.length!==1)return problem('SIGNATURE_QUESTION_MISSING_OR_DUPLICATE');
  summary.signatureResponsesFound++;
  const field=found[0];
  if((field.submissionId!==undefined&&
      field.submissionId!==record.id)||
     (field.formId!==undefined&&field.formId!==FORM_ID))
   return problem('SIGNATURE_RESPONSE_IDS_MISMATCH');
  const parsed=parseSignatureAnswer(field.answer);
  summary.answerShapes[parsed.shape]=(summary.answerShapes[parsed.shape]||0)+1;
  // Display-only count, no automatic use: answer is the canonical field.
  if(secureTallyFileUrl(field.formattedAnswer))
   summary.formattedAnswerSafeUrlCount++;
  if(!parsed.url)return problem('SIGNATURE_ANSWER_LINK_FORMAT');
  if(urls.has(parsed.url))return problem('DUPLICATE_SIGNATURE_LINK');
  urls.add(parsed.url);
  links.push(parsed.url);
  summary.acceptedReferences++;
 }
 return {links,summary};
}
function extractTestSignatureLinks(body){
 return inspectTestSignatureLinks(body).links;
}
async function checkDevSignatureImageBytes({
 getApi,getImage,apiKey
}={}){
 if(FORM_ID!=='OQGrdk'||typeof getApi!=='function'||
   typeof getImage!=='function'||typeof apiKey!=='string'||
   apiKey.length<12||apiKey.length>4096||/[\r\n]/.test(apiKey))
  return result('DEV_SIGNATURE_IMAGE_READERS_NOT_CONFIGURED');
 let api;
 try{
  api=await getApi({
   method:'GET',hostname:'api.tally.so',path:API_PATH,
   headers:{Authorization:'Bearer '+apiKey,
    'tally-version':API_VERSION,Accept:'application/json'}
  });
 }catch(_){return result('DEV_SIGNATURE_API_GET_UNAVAILABLE');}
 if(!api||api.statusCode!==200||typeof api.body!=='string'||
    !api.body||Buffer.byteLength(api.body,'utf8')>4*1024*1024)
  return result('DEV_SIGNATURE_API_GET_NON_SUCCESS');
 let extraction;
 try{extraction=inspectTestSignatureLinks(JSON.parse(api.body));}
 catch(_){return result('DEV_SIGNATURE_RESPONSE_SCHEMA_INVALID');}
 if(!extraction.links)return result('DEV_SIGNATURE_RESPONSE_LINKS_REQUIRE_REVIEW',
  extraction.summary);
 const links=extraction.links;
 const hashCounts=new Map(),mimes={png:0,jpeg:0,webp:0};
 let checked=0;
 for(const signedUrl of links){
  // The URL is a sensitive capability: pass only to validated storage.tally.so
  // HTTPS GET adapter; never expose it, log it, or follow a redirect.
  let r;
  try{r=await getImage({
   method:'GET',url:signedUrl,maxBytes:MAX_IMAGE_BYTES,
   expectedHost:'storage.tally.so'
  });}
  catch(_){return result('DEV_SIGNATURE_IMAGE_READ_FAILED',{checkedCount:checked});}
  if(!r||r.statusCode!==200||!Buffer.isBuffer(r.body))
   return result('DEV_SIGNATURE_IMAGE_HTTP_ERROR',{checkedCount:checked});
  const mime=imageMime(r.body);
  if(!mime)
   return result('DEV_SIGNATURE_IMAGE_MAGIC_OR_SIZE_INVALID',{checkedCount:checked});
  const hash=createHash('sha256').update(r.body).digest('hex');
  hashCounts.set(hash,(hashCounts.get(hash)||0)+1);
  mimes[mime.split('/')[1]]++;
  checked++;
 }
 // Hashes and signed URLs remain memory-only; return count histogram only.
 // 12 files / 10 hashes does NOT reveal whether there are two repeated
 // pairs or one triple. A grouped histogram distinguishes them without
 // exposing which response, person, file URL or raw hash matches.
 const duplicateSizeCounts={};
 let duplicateGroupCount=0,duplicateExtraFiles=0;
 for(const count of hashCounts.values()){
  if(count<2)continue;
  duplicateGroupCount++;
  duplicateExtraFiles+=count-1;
  duplicateSizeCounts[String(count)]=(duplicateSizeCounts[String(count)]||0)+1;
 }
 return result('DEV_SIGNATURE_IMAGE_BYTES_OBSERVED_ONLY',{
  signatureFileBytesReadable:true,signatureImageMagicVerified:true,
  inspectedImageCount:checked,distinctImageHashCount:hashCounts.size,
  duplicateImageGroupCount:duplicateGroupCount,
  duplicateImageExtraFileCount:duplicateExtraFiles,
  duplicateImageGroupSizes:Object.freeze(duplicateSizeCounts),
  duplicateImageContentRequiresManualReview:duplicateGroupCount>0,
  observedMimeCounts:Object.freeze(mimes),
  filesWritten:0
 });
}
module.exports={FORM_ID,MAX_IMAGE_BYTES,secureTallyFileUrl,imageMime,
 extractTestSignatureLinks,inspectTestSignatureLinks,parseSignatureAnswer,
 checkDevSignatureImageBytes};
