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
function extractTestSignatureLinks(body){
 if(!body||typeof body!=='object'||Array.isArray(body)||
    body.page!==1||body.hasMore!==false||
    !Array.isArray(body.submissions)||body.submissions.length!==12)
  return null;
 const ids=new Set(),urls=new Set(),links=[];
 for(const record of body.submissions){
  if(!record||record.formId!==FORM_ID||record.isCompleted!==true||
    typeof record.id!=='string'||!record.id||ids.has(record.id)||
    typeof record.submittedAt!=='string'||!Array.isArray(record.responses))
   return null;
  const t=Date.parse(record.submittedAt);
  if(!Number.isFinite(t)||t<TEST_DAY_START||t>=TEST_DAY_END)return null;
  ids.add(record.id);
  const found=record.responses.filter(r=>r&&
    r.questionId===PINS.signature.questionId);
  if(found.length!==1||!secureTallyFileUrl(found[0].answer)||
     (found[0].submissionId!==undefined&&
      found[0].submissionId!==record.id)||
     (found[0].formId!==undefined&&found[0].formId!==FORM_ID))
   return null;
  if(urls.has(found[0].answer))return null;
  urls.add(found[0].answer);
  links.push(found[0].answer);
 }
 return links;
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
 let links;
 try{links=extractTestSignatureLinks(JSON.parse(api.body));}
 catch(_){return result('DEV_SIGNATURE_RESPONSE_SCHEMA_INVALID');}
 if(!links)return result('DEV_SIGNATURE_RESPONSE_LINKS_REQUIRE_REVIEW');
 const hashes=new Set(),mimes={png:0,jpeg:0,webp:0};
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
  hashes.add(createHash('sha256').update(r.body).digest('hex'));
  mimes[mime.split('/')[1]]++;
  checked++;
 }
 return result('DEV_SIGNATURE_IMAGE_BYTES_OBSERVED_ONLY',{
  signatureFileBytesReadable:true,signatureImageMagicVerified:true,
  inspectedImageCount:checked,distinctImageHashCount:hashes.size,
  observedMimeCounts:Object.freeze(mimes),
  filesWritten:0
 });
}
module.exports={FORM_ID,MAX_IMAGE_BYTES,secureTallyFileUrl,imageMime,
 extractTestSignatureLinks,checkDevSignatureImageBytes};
