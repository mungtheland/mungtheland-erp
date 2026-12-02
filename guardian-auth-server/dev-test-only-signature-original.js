'use strict';

const {createHash}=require('node:crypto');
const {MAX_IMAGE_BYTES,imageMime,secureTallyFileUrl}=require('./dev-tally-signature-image-readonly');

const FORM_ID='KplMQg';
const ID=/^[A-Za-z0-9_-]{1,160}$/;
const SHA256=/^[a-f0-9]{64}$/;

function isPng(bytes){
 if(imageMime(bytes)!=='image/png')return false;
 if(bytes.length<45||bytes.readUInt32BE(8)!==13||
    bytes.toString('ascii',12,16)!=='IHDR'||
    bytes.readUInt32BE(16)===0||bytes.readUInt32BE(20)===0)return false;
 let hasData=false;
 for(let offset=33;offset+12<=bytes.length;){
  const length=bytes.readUInt32BE(offset);
  const type=bytes.toString('ascii',offset+4,offset+8);
  const next=offset+12+length;
  if(next>bytes.length)return false;
  if(type==='IDAT'&&length>0)hasData=true;
  if(type==='IEND')return hasData&&length===0&&next===bytes.length;
  offset=next;
 }
 return false;
}

// The approved reader must independently bind the chosen original to the
// existing test submission. This seam makes no assumptions about API answers.
function createTestOnlySignatureOriginalReader({submissionReader,readOriginal}={}){
 if(submissionReader?.kind!=='TEST_ONLY_APPROVED_SUBMISSION_READ_ONLY'||
    typeof submissionReader.read!=='function'||typeof readOriginal!=='function')
  throw Error('TEST_ONLY_SIGNATURE_READ_PORTS_REQUIRED');

 return Object.freeze({async inspect({submissionId}={}){
  const result=(reason,extra={})=>Object.freeze({
   reason,readOnly:true,writes:0,originalObserved:false,
   submissionTimeTermsVerified:false,contractSignedVerified:false,
   paymentEligible:false,passIssuable:false,...extra
  });
  if(typeof submissionId!=='string'||!ID.test(submissionId))
   return result('TEST_ONLY_SIGNATURE_SUBMISSION_INVALID');
  let selection;
  try{selection=await submissionReader.read({formId:FORM_ID,submissionId});}
  catch(_){return result('TEST_ONLY_SIGNATURE_SELECTION_UNAVAILABLE');}
  if(selection?.formId!==FORM_ID||selection.submissionId!==submissionId||
     selection.mode!=='TEST_ONLY'||selection.originals?.length!==1||
     !Array.isArray(selection.originals))
   return result('TEST_ONLY_SIGNATURE_SELECTION_UNVERIFIED');
  const {url,expectedSha256}=selection.originals[0]??{};
  if(!secureTallyFileUrl(url)||(expectedSha256!==undefined&&
     (typeof expectedSha256!=='string'||!SHA256.test(expectedSha256))))
   return result('TEST_ONLY_SIGNATURE_ORIGINAL_REFERENCE_INVALID');
  let response;
  try{response=await readOriginal({method:'GET',url,maxBytes:MAX_IMAGE_BYTES,redirect:'error'});}
  catch(_){return result('TEST_ONLY_SIGNATURE_ORIGINAL_UNAVAILABLE');}
  if(response?.statusCode!==200||!isPng(response.body))
   return result('TEST_ONLY_SIGNATURE_PNG_INVALID');
  const sha256=createHash('sha256').update(response.body).digest('hex');
  if(expectedSha256!==undefined&&sha256!==expectedSha256)
   return result('TEST_ONLY_SIGNATURE_ORIGINAL_DIGEST_MISMATCH');
  return result('TEST_ONLY_SIGNATURE_BYTES_OBSERVED',{
   originalObserved:true,mediaType:'image/png',byteLength:response.body.length,
   referenceDigestMatched:expectedSha256!==undefined
  });
 }});
}

module.exports={createTestOnlySignatureOriginalReader};
