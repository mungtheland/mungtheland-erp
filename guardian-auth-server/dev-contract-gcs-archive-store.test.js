'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createDevContractGcsArchiveStore:make,PROJECT,MAX_BYTES,MIN_RETENTION_SECONDS}=
 require('./dev-contract-gcs-archive-store');
const name='mungtheland-dev-contract-evidence-synthetic';
const projNumber='1234567890';
const ID='DEV-SYNTHETIC-INTAKE-01';
const payload=Buffer.from('SYNTHETIC signed package, NOT personal data');
function fakeBucket({metaChange=null,afterWriteFailure=false,readError=false}={}){
 const objects=new Map();let next=1,saveCalls=[];
 const info={name,projectNumber:projNumber,
  iamConfiguration:{uniformBucketLevelAccess:{enabled:true},publicAccessPrevention:'enforced'},
  retentionPolicy:{isLocked:true,retentionPeriod:String(MIN_RETENTION_SECONDS)}};
 if(metaChange)metaChange(info);
 const bucket={name,
  getMetadata:async()=>[info],
  file:(key,opts={})=>({
   save:async(bytes,options)=>{
    saveCalls.push({key,options});
    if(objects.has(key)){const err=Error('duplicate');err.code=412;throw err;}
    objects.set(key,{bytes:Buffer.from(bytes),generation:String(next++)});
    if(afterWriteFailure)throw Error('connection reset after write');
   },
   getMetadata:async()=>{
    const obj=objects.get(key);
    if(!obj)throw Error('not found');
    if(opts.generation&&String(opts.generation)!==obj.generation)throw Error('version missing');
    return [{generation:obj.generation,size:String(obj.bytes.length)}];
   },
   download:async()=>{
    if(readError)throw Error('SECRET_STORED_BYTES');
    const obj=objects.get(key);if(!obj||String(opts.generation)!==obj.generation)throw Error('not found');
    return [Buffer.from(obj.bytes)];
   }
  })
 };
 return {bucket,objects,saveCalls,info};
}
const service=f=>make({bucket:f.bucket,expectedBucketName:name,expectedProjectNumber:projNumber});
function safe(res){
 assert.equal(res.contractSignedVerified,false);assert.equal(res.erpApproved,false);
 assert.equal(res.paymentEligible,false);assert.equal(res.passIssuable,false);
 assert.equal(res.environment,'DEV');
 assert.equal(JSON.stringify({...res,bytes:undefined}).includes('SECRET'),false);
}
test('successful synthetic create-only storage and generation-pinned byte read never grant approvals',async()=>{
 const f=fakeBucket(),s=service(f);
 const out=await s.createOnce({intakeSubmissionId:ID,originalBytes:payload});safe(out);
 assert.equal(out.status,'PRESERVED_UNAPPROVED');assert.equal(out.writes,1);
 assert.match(out.originalSha256,/^[a-f0-9]{64}$/);assert.equal(out.generation,'1');
 assert.equal(f.saveCalls[0].options.preconditionOpts.ifGenerationMatch,0);
 assert.equal(f.saveCalls[0].options.validation,'crc32c');
 assert.equal(f.saveCalls[0].options.resumable,false);
 const read=await s.readOriginal({intakeSubmissionId:ID,generation:out.generation,expectedSha256:out.originalSha256});
 safe(read);assert.equal(read.writes,0);assert.equal(read.reason,'DEV_ARCHIVE_BYTES_READ_ONLY');
 assert.deepEqual(read.bytes,payload);
 assert.ok(!f.saveCalls[0].key.includes(ID));
});
test('concurrent attempts produce one saved object with no overwrite',async()=>{
 const f=fakeBucket(),s=service(f);
 const results=await Promise.all(Array.from({length:40},()=>s.createOnce({intakeSubmissionId:ID,originalBytes:payload})));
 assert.equal(results.filter(x=>x.status==='PRESERVED_UNAPPROVED').length,1);
 assert.equal(results.filter(x=>x.reason==='DEV_ARCHIVE_DUPLICATE_REJECTED').length,39);
 assert.equal(f.objects.size,1);
 for(const x of results)safe(x);
});
test('ambiguous network failure never retries or claims confirmed preservation',async()=>{
 const f=fakeBucket({afterWriteFailure:true}),s=service(f);
 const first=await s.createOnce({intakeSubmissionId:ID,originalBytes:payload});safe(first);
 assert.equal(first.reason,'DEV_ARCHIVE_WRITE_OUTCOME_UNKNOWN');assert.equal(first.writes,null);
 assert.equal(first.readOnly,false);
 assert.equal(f.objects.size,1);
 const again=await s.createOnce({intakeSubmissionId:ID,originalBytes:payload});safe(again);
 assert.equal(again.reason,'DEV_ARCHIVE_DUPLICATE_REJECTED');assert.equal(f.objects.size,1);
});
test('policy gates reject unlocked, public, insufficient retention, other project',async()=>{
 const changes=[
  x=>{x.retentionPolicy.isLocked=false;},
  x=>{x.retentionPolicy.retentionPeriod='86400';},
  x=>{x.iamConfiguration.publicAccessPrevention='inherited';},
  x=>{x.iamConfiguration.uniformBucketLevelAccess.enabled=false;},
  x=>{x.projectNumber='99887766';},
  x=>{x.name='not-expected';}
 ];
 for(const ch of changes){
  const f=fakeBucket({metaChange:ch}),s=service(f),r=await s.createOnce({intakeSubmissionId:ID,originalBytes:payload});
  safe(r);assert.equal(r.reason,'DEV_ARCHIVE_BUCKET_POLICY_UNVERIFIED');assert.equal(f.saveCalls.length,0);
 }
});
test('invalid IDs, empty/non-buffer/oversized content rejected before storage access',async()=>{
 const f=fakeBucket(),s=service(f);
 for(const example of [{intakeSubmissionId:'../../unsafe',originalBytes:payload},
  {intakeSubmissionId:ID,originalBytes:Buffer.alloc(0)},
  {intakeSubmissionId:ID,originalBytes:'PRIVATE DATA'},
  {intakeSubmissionId:ID,originalBytes:Buffer.alloc(MAX_BYTES+1)}]){
  const r=await s.createOnce(example);safe(r);assert.equal(r.reason,'DEV_ARCHIVE_INPUT_INVALID');
 }
 assert.equal(f.saveCalls.length,0);
});
test('modified and truncated stored bytes fail digest checks',async()=>{
 const f=fakeBucket(),s=service(f),out=await s.createOnce({intakeSubmissionId:ID,originalBytes:payload});
 const [entry]=f.objects.values();entry.bytes=Buffer.from('CHANGED');
 const r=await s.readOriginal({intakeSubmissionId:ID,generation:out.generation,expectedSha256:out.originalSha256});
 safe(r);assert.equal(r.reason,'DEV_ARCHIVE_DIGEST_MISMATCH');
});
test('read refuses wrong version or checksum without writing',async()=>{
 const f=fakeBucket(),s=service(f),out=await s.createOnce({intakeSubmissionId:ID,originalBytes:payload});
 const missing=await s.readOriginal({intakeSubmissionId:ID,generation:'999',expectedSha256:out.originalSha256});
 safe(missing);assert.equal(missing.reason,'DEV_ARCHIVE_READ_UNAVAILABLE');
 const invalid=await s.readOriginal({intakeSubmissionId:ID,generation:out.generation,expectedSha256:'notsha'});
 safe(invalid);assert.equal(invalid.reason,'DEV_ARCHIVE_READ_REFERENCE_INVALID');
});
test('storage reader failures yield generic status without raw exceptions',async()=>{
 const f=fakeBucket({readError:true}),s=service(f);
 const r=await s.createOnce({intakeSubmissionId:ID,originalBytes:payload});safe(r);
 assert.equal(r.reason,'DEV_ARCHIVE_PERSISTENCE_UNCONFIRMED');
 assert.equal(f.objects.size,1);
});
test('constructor rejects other buckets or missing project authorization',()=>{
 assert.throws(()=>make({}),/DEV_ARCHIVE_STORE_NOT_CONFIGURED/);
 const f=fakeBucket();
 assert.throws(()=>make({bucket:f.bucket,expectedBucketName:name,expectedProjectNumber:''}),
  /DEV_ARCHIVE_STORE_NOT_CONFIGURED/);
 assert.throws(()=>make({bucket:f.bucket,expectedBucketName:'prod-contracts',expectedProjectNumber:projNumber}),
  /DEV_ARCHIVE_STORE_NOT_CONFIGURED/);
 assert.equal(PROJECT,'mungtheland-guardian-test');
});
