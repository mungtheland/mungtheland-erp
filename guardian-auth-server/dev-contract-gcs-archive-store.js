'use strict';
// DEV-only GCS raw-byte archive storage port. NOT connected to live Tally/ERP.
// Only verified server-side ingestion may eventually invoke createOnce. A GCS
// write/read-back proves byte persistence, not provenance, signing or approval.
const {createHash,timingSafeEqual}=require('node:crypto');
const PROJECT='mungtheland-guardian-test';
const MAX_BYTES=5*1024*1024;
const MIN_RETENTION_SECONDS=2*365*24*60*60;
const ID=/^[A-Za-z0-9._:-]{1,160}$/;
const SHA=/^[a-f0-9]{64}$/;
const GENERATION=/^[1-9][0-9]*$/;
const NAME=/^mungtheland-dev-contract-evidence-[a-z0-9-]{3,60}$/;
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const pathFor=id=>'dev/signed-contract-v1/'+hash(Buffer.from(id,'utf8'))+'.bin';
const safe=(status,reason,other={})=>Object.freeze({
 status,reason,environment:'DEV',readOnly:status!=='PRESERVED_UNAPPROVED',
 contractSignedVerified:false,erpApproved:false,paymentEligible:false,
 passIssuable:false,...other
});
// Storage guards MUST be configured independently of form data. Bucket Lock
// has irreversible consequences; this code never creates/locks buckets.
function createDevContractGcsArchiveStore({bucket,expectedBucketName,expectedProjectNumber}={}){
 if(!bucket||typeof bucket.getMetadata!=='function'||typeof bucket.file!=='function'||
   typeof expectedBucketName!=='string'||!NAME.test(expectedBucketName)||
   bucket.name!==expectedBucketName||
   typeof expectedProjectNumber!=='string'||!/^[1-9][0-9]+$/.test(expectedProjectNumber))
  throw Error('DEV_ARCHIVE_STORE_NOT_CONFIGURED');
 async function bucketSafe(){
  try{
   const [meta]=await bucket.getMetadata();
   return meta?.name===expectedBucketName&&
    String(meta?.projectNumber||'')===expectedProjectNumber&&
    meta?.iamConfiguration?.uniformBucketLevelAccess?.enabled===true&&
    meta?.iamConfiguration?.publicAccessPrevention==='enforced'&&
    meta?.retentionPolicy?.isLocked===true&&
    Number(meta.retentionPolicy.retentionPeriod)>=MIN_RETENTION_SECONDS&&
    Number.isFinite(Number(meta.retentionPolicy.retentionPeriod));
  }catch(_){return false;}
 }
 function validMeta(meta,expectedGeneration,expectedSize){
  return meta&&String(meta.generation)===String(expectedGeneration)&&
   GENERATION.test(String(meta.generation))&&Number(meta.size)===expectedSize;
 }
 async function readVersion(key,generation,expectedSha256,maxBytes){
  if(!GENERATION.test(String(generation))||!SHA.test(expectedSha256||''))
   return {status:'BLOCKED',reason:'DEV_ARCHIVE_READ_REFERENCE_INVALID'};
  try{
   const file=bucket.file(key,{generation:String(generation)});
   const [meta]=await file.getMetadata();
   const bytes=Number(meta?.size);
   if(!Number.isSafeInteger(bytes)||bytes<1||bytes>maxBytes||
      !validMeta(meta,generation,bytes))
    return {status:'BLOCKED',reason:'DEV_ARCHIVE_OBJECT_METADATA_INVALID'};
   const [original]=await file.download();
   if(!Buffer.isBuffer(original)||original.length!==bytes||
      !timingSafeEqual(Buffer.from(expectedSha256,'hex'),
       createHash('sha256').update(original).digest()))
    return {status:'BLOCKED',reason:'DEV_ARCHIVE_DIGEST_MISMATCH'};
   return {status:'VERIFIED',bytes:original};
  }catch(_){return {status:'BLOCKED',reason:'DEV_ARCHIVE_READ_UNAVAILABLE'};}
 }
 return Object.freeze({
  async createOnce({intakeSubmissionId,originalBytes}={}){
   if(!ID.test(intakeSubmissionId||'')||!Buffer.isBuffer(originalBytes)||
      originalBytes.length<1||originalBytes.length>MAX_BYTES)
    return safe('BLOCKED','DEV_ARCHIVE_INPUT_INVALID',{writes:0});
   if(!await bucketSafe())return safe('BLOCKED','DEV_ARCHIVE_BUCKET_POLICY_UNVERIFIED',{writes:0});
   const key=pathFor(intakeSubmissionId),checksum=hash(originalBytes);
   // Only one live object per submission key; the locked retention policy
   // prevents overwriting/deleting the live original within its retention.
   try{
    await bucket.file(key).save(originalBytes,{
     resumable:false,validation:'crc32c',
     preconditionOpts:{ifGenerationMatch:0},
     metadata:{contentType:'application/octet-stream',cacheControl:'no-store'}
    });
   }catch(e){
    if(e?.code===412)return safe('BLOCKED','DEV_ARCHIVE_DUPLICATE_REJECTED',{writes:0});
    // A network error may have occurred AFTER the object was created.
    // No blind retry; reconcile with trusted bucket metadata by separate read.
    return safe('NEEDS_REVIEW','DEV_ARCHIVE_WRITE_OUTCOME_UNKNOWN',{writes:0});
   }
   try{
    const [meta]=await bucket.file(key).getMetadata();
    const generation=String(meta?.generation||'');
    if(!GENERATION.test(generation)||!validMeta(meta,generation,originalBytes.length))
     return safe('NEEDS_REVIEW','DEV_ARCHIVE_PERSISTENCE_UNCONFIRMED',{writes:1});
    const verified=await readVersion(key,generation,checksum,MAX_BYTES);
    if(verified.status!=='VERIFIED')
     return safe('NEEDS_REVIEW','DEV_ARCHIVE_PERSISTENCE_UNCONFIRMED',{writes:1});
    return safe('PRESERVED_UNAPPROVED','DEV_ARCHIVE_BYTES_RECORDED_ONLY',{
     writes:1,originalSha256:checksum,generation
    });
   }catch(_){return safe('NEEDS_REVIEW','DEV_ARCHIVE_PERSISTENCE_UNCONFIRMED',{writes:1});}
  },
  async readOriginal({intakeSubmissionId,generation,expectedSha256}={}){
   if(!ID.test(intakeSubmissionId||'')||
      !GENERATION.test(String(generation))||!SHA.test(expectedSha256||''))
    return safe('BLOCKED','DEV_ARCHIVE_READ_REFERENCE_INVALID',{writes:0});
   if(!await bucketSafe())return safe('BLOCKED','DEV_ARCHIVE_BUCKET_POLICY_UNVERIFIED',{writes:0});
   const result=await readVersion(pathFor(intakeSubmissionId),generation,expectedSha256,MAX_BYTES);
   if(result.status!=='VERIFIED')return safe('BLOCKED',result.reason,{writes:0});
   // Raw bytes are returned ONLY to a trusted server-side caller, not an HTTP API.
   return safe('NEEDS_REVIEW','DEV_ARCHIVE_BYTES_READ_ONLY',{
    writes:0,bytes:result.bytes,originalSha256:expectedSha256,generation:String(generation)
   });
  }
 });
}
module.exports={PROJECT,MAX_BYTES,MIN_RETENTION_SECONDS,createDevContractGcsArchiveStore};
