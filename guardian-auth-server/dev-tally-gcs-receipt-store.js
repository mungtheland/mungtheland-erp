'use strict';
// DEV-only, UNWIRED Tally canonical-delivery GCS receipt port.
// Separate from signed-contract archives. Does not authenticate an incoming
// webhook, authorize an ACK, prove acceptance, or configure cloud resources.
// A trusted coordinator MUST verify the official Tally HMAC before use.
const {createHash,timingSafeEqual}=require('node:crypto');
const {INTAKE_FORM_ID,PROJECT}=require('./dev-tally-webhook-replay-ledger');
const {MAX_BODY_BYTES}=require('./dev-tally-webhook-verifier');
const RECEIPT_TYPE='SIGNED_TALLY_CANONICAL_EVENT';
const RECEIPT_TAG='DEV_TALLY_RECEIPT_V1';
const MIN_TECHNICAL_RETENTION_SECONDS=30*24*60*60; // NOT a legal retention policy
const NAME=/^mungtheland-dev-tally-receipts-[a-z0-9-]{3,60}$/;
const ID=/^[A-Za-z0-9._:-]{1,160}$/;
const SHA=/^[0-9a-f]{64}$/;
const GENERATION=/^[1-9][0-9]*$/;
const sha=x=>createHash('sha256').update(x).digest('hex');
const eqHash=(a,b)=>SHA.test(a||'')&&SHA.test(b||'')&&
  timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'));
const result=(status,reason,writes)=>Object.freeze({
 status,reason,writes,environment:'DEV',
 contractSignedVerified:false,originalSignedContractArchived:false,
 submissionTermsCaptured:false,archiveWriteAuthorized:false,
 erpApproved:false,paymentEligible:false,passIssuable:false
});
function validRef(r){
 return r?.environment==='DEV'&&r.formId===INTAKE_FORM_ID&&
  typeof r.eventId==='string'&&ID.test(r.eventId)&&
  typeof r.submissionId==='string'&&ID.test(r.submissionId)&&
  Number.isSafeInteger(r.canonicalBytesLength)&&
  r.canonicalBytesLength>0&&r.canonicalBytesLength<=MAX_BODY_BYTES&&
  typeof r.expectedSha256==='string'&&SHA.test(r.expectedSha256);
}
function keyFor(ref){
 const components=['DEV_TALLY_EVENT_RECEIPT_V1',PROJECT,INTAKE_FORM_ID,
  ref.eventId,ref.submissionId];
 return 'dev/tally-canonical-receipts-v1/'+
  sha(Buffer.from(components.join('\0'),'utf8'))+'.json';
}
function canonicalProof(r){
 if(!Buffer.isBuffer(r.canonicalBytes)||
    r.canonicalBytes.length!==r.canonicalBytesLength||
    !eqHash(r.expectedSha256,sha(r.canonicalBytes)))return false;
 let parsed;
 try{
  const str=r.canonicalBytes.toString('utf8');
  if(!Buffer.from(str,'utf8').equals(r.canonicalBytes))return false;
  parsed=JSON.parse(str);
  if(!Buffer.from(JSON.stringify(parsed),'utf8').equals(r.canonicalBytes))return false;
 }catch(_){return false;}
 return parsed&&!Array.isArray(parsed)&&typeof parsed==='object'&&
  parsed.eventType==='FORM_RESPONSE'&&parsed.eventId===r.eventId&&
  parsed.data&&typeof parsed.data==='object'&&!Array.isArray(parsed.data)&&
  parsed.data.formId===INTAKE_FORM_ID&&
  parsed.data.submissionId===r.submissionId&&
  parsed.data.responseId===r.submissionId;
}
function createDevTallyGcsReceiptStore({bucket,expectedBucketName,
 expectedProjectNumber,projectId=PROJECT}={}){
 if(projectId!==PROJECT||!bucket||
    typeof bucket.getMetadata!=='function'||typeof bucket.file!=='function'||
    typeof expectedBucketName!=='string'||!NAME.test(expectedBucketName)||
    bucket.name!==expectedBucketName||
    typeof expectedProjectNumber!=='string'||
    !/^[1-9][0-9]+$/.test(expectedProjectNumber))
  throw Error('DEV_TALLY_RECEIPT_BUCKET_NOT_CONFIGURED');
 async function policyVerified(){
  try{
   const [meta]=await bucket.getMetadata();
   return meta?.name===expectedBucketName&&
    String(meta?.projectNumber||'')===expectedProjectNumber&&
    meta?.iamConfiguration?.uniformBucketLevelAccess?.enabled===true&&
    meta?.iamConfiguration?.publicAccessPrevention==='enforced'&&
    meta?.retentionPolicy?.isLocked===true&&
    Number.isFinite(Number(meta.retentionPolicy.retentionPeriod))&&
    Number(meta.retentionPolicy.retentionPeriod)>=MIN_TECHNICAL_RETENTION_SECONDS;
  }catch(_){return false;}
 }
 return Object.freeze({
  kind:'DEV_CANONICAL_TALLY_DELIVERY_CREATE_ONCE',
  async createOnce(ref={}){
   if(!validRef(ref)||!canonicalProof(ref))
    return result('BLOCKED','DEV_TALLY_RECEIPT_INPUT_UNVERIFIED',0);
   if(!await policyVerified())
    return result('BLOCKED','DEV_TALLY_RECEIPT_BUCKET_POLICY_UNVERIFIED',0);
   const key=keyFor(ref);
   try{
    await bucket.file(key).save(ref.canonicalBytes,{
     resumable:false,validation:'crc32c',
     preconditionOpts:{ifGenerationMatch:0},
     metadata:{
      contentType:'application/json',
      cacheControl:'no-store',
      metadata:{receiptSchemaTag:RECEIPT_TAG}
     }
    });
    // Creation alone is NOT verified preservation; caller must invoke
    // verifyStored, then independently commit its replay ledger.
    return result('CREATED','DEV_TALLY_RECEIPT_CREATE_UNVERIFIED',1);
   }catch(e){
    if(e?.code===412)
     return result('ALREADY_EXISTS','DEV_TALLY_RECEIPT_DUPLICATE_UNVERIFIED',0);
    // Ambiguous network errors may happen after successful object creation.
    // Caller must independently read back; never retry a blind overwrite.
    return result('UNKNOWN','DEV_TALLY_RECEIPT_WRITE_OUTCOME_UNKNOWN',null);
   }
  },
  async verifyStored(ref={}){
   if(!validRef(ref))
    return {status:'BLOCKED',reason:'DEV_TALLY_RECEIPT_READ_REFERENCE_INVALID'};
   if(!await policyVerified())
    return {status:'BLOCKED',reason:'DEV_TALLY_RECEIPT_BUCKET_POLICY_UNVERIFIED'};
   const key=keyFor(ref);
   try{
    const [head]=await bucket.file(key).getMetadata();
    const generation=String(head?.generation||'');
    const size=Number(head?.size);
    if(!GENERATION.test(generation)||!Number.isSafeInteger(size)||
       size!==ref.canonicalBytesLength||
       head?.contentType!=='application/json'||
       head?.metadata?.receiptSchemaTag!==RECEIPT_TAG||
       (head?.contentEncoding&&head.contentEncoding!=='identity'))
     return {status:'BLOCKED',reason:'DEV_TALLY_RECEIPT_OBJECT_METADATA_INVALID'};
    const pinned=bucket.file(key,{generation});
    const [generationHead]=await pinned.getMetadata();
    if(String(generationHead?.generation)!==generation||
       Number(generationHead?.size)!==size||
       generationHead?.metadata?.receiptSchemaTag!==RECEIPT_TAG)
     return {status:'BLOCKED',reason:'DEV_TALLY_RECEIPT_GENERATION_MISMATCH'};
    const [actual]=await pinned.download();
    if(!Buffer.isBuffer(actual)||actual.length!==size||
       !eqHash(sha(actual),ref.expectedSha256))
     return {status:'BLOCKED',reason:'DEV_TALLY_RECEIPT_DIGEST_MISMATCH'};
    // No raw body, URLs or guardian data is returned to the coordinator.
    return Object.freeze({
     status:'VERIFIED',environment:'DEV',
     receiptType:RECEIPT_TYPE,immutable:true,
     byteLength:size,sha256:sha(actual)
    });
   }catch(_){
    return {status:'BLOCKED',reason:'DEV_TALLY_RECEIPT_READ_UNAVAILABLE'};
   }
  }
 });
}
module.exports={PROJECT,INTAKE_FORM_ID,RECEIPT_TYPE,RECEIPT_TAG,
 MIN_TECHNICAL_RETENTION_SECONDS,MAX_BODY_BYTES,createDevTallyGcsReceiptStore};
