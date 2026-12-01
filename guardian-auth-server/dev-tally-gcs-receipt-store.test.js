'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createHash,createHmac}=require('node:crypto');
const {PROJECT,INTAKE_FORM_ID,RECEIPT_TYPE,RECEIPT_TAG,
 MIN_TECHNICAL_RETENTION_SECONDS,MAX_BODY_BYTES,
 createDevTallyGcsReceiptStore:make}=require('./dev-tally-gcs-receipt-store');
const {createDevTallyDurableReceiptPlan}=require('./dev-tally-durable-receipt-plan');
const {createDevTallyReplayLedger}=require('./dev-tally-webhook-replay-ledger');
const BUCKET='mungtheland-dev-tally-receipts-synthetic';
const PROJECT_NUMBER='1234567890';
const EVENT='DEV-EVENT-001',SUBMISSION='DEV-SUBMISSION-001';
const SECRET='synthetic-hmac-secret-for-test-signatures';
const LEDGER='independent-synthetic-ledger-secret-for-tests';
const digest=x=>createHash('sha256').update(x).digest('hex');
function payload(eventId=EVENT,submissionId=SUBMISSION){
 return {eventId,eventType:'FORM_RESPONSE',createdAt:'2026-12-08T12:00:00Z',
  data:{formId:INTAKE_FORM_ID,submissionId,responseId:submissionId,
   createdAt:'2026-12-08T11:59:59Z',
   fields:[{key:'SYNTHETIC',type:'INPUT_TEXT',
    value:'SYNTHETIC_PRIVATE_NAME_DO_NOT_LOG'}]}};
}
function reference(obj=payload()){
 const canonicalBytes=Buffer.from(JSON.stringify(obj),'utf8');
 return {environment:'DEV',formId:INTAKE_FORM_ID,eventId:obj.eventId,
  submissionId:obj.data.submissionId,expectedSha256:digest(canonicalBytes),
  canonicalBytesLength:canonicalBytes.length,canonicalBytes};
}
function fakeBucket({policyChange,failAfterWrite=false,readUnavailable=false}={}){
 const state=new Map(),saved=[];
 let nextGeneration=1;
 const bucketInfo={
  name:BUCKET,projectNumber:PROJECT_NUMBER,
  iamConfiguration:{uniformBucketLevelAccess:{enabled:true},
   publicAccessPrevention:'enforced'},
  retentionPolicy:{isLocked:true,retentionPeriod:String(MIN_TECHNICAL_RETENTION_SECONDS)}
 };
 if(policyChange)policyChange(bucketInfo);
 const bucket={
  name:BUCKET,
  getMetadata:async()=>[bucketInfo],
  file:(key,{generation}={})=>({
   save:async(bytes,options)=>{
    saved.push({key,options});
    if(state.has(key)){const e=Error('duplicate');e.code=412;throw e;}
    state.set(key,{bytes:Buffer.from(bytes),generation:String(nextGeneration++),
     size:String(bytes.length),contentType:options.metadata.contentType,
     contentEncoding:undefined,
     metadata:{...options.metadata.metadata}});
    if(failAfterWrite)throw Error('SIMULATED_PRIVATE_NETWORK_FAILURE');
   },
   getMetadata:async()=>{
    const entry=state.get(key);
    if(!entry)throw Error('absent');
    if(generation!==undefined&&entry.generation!==String(generation))
     throw Error('wrong generation');
    return [{
     generation:entry.generation,size:entry.size,
     contentType:entry.contentType,contentEncoding:entry.contentEncoding,
     metadata:{...entry.metadata}
    }];
   },
   download:async()=>{
    if(readUnavailable)throw Error('SIMULATED_PRIVATE_STORAGE_ERROR');
    const entry=state.get(key);
    if(!entry||entry.generation!==String(generation))
     throw Error('wrong generation');
    return [Buffer.from(entry.bytes)];
   }
  })
 };
 return {bucket,state,saved,bucketInfo};
}
const service=x=>make({bucket:x.bucket,expectedBucketName:BUCKET,
 expectedProjectNumber:PROJECT_NUMBER});
function safe(x){
 assert.equal('canonicalBytes'in x,false);
 assert.equal('bytes'in x,false);
 assert.equal('originalRawBody'in x,false);
 assert.equal('signingSecret'in x,false);
 assert.equal(JSON.stringify(x).includes('SYNTHETIC_PRIVATE_NAME'),false);
 if('paymentEligible'in x)assert.equal(x.paymentEligible,false);
 if('passIssuable'in x)assert.equal(x.passIssuable,false);
 if('contractSignedVerified'in x)assert.equal(x.contractSignedVerified,false);
}
test('dedicated Tally receipt port identity cannot be confused with contract archive',()=>{
 const f=fakeBucket(),s=service(f);
 assert.equal(s.kind,'DEV_CANONICAL_TALLY_DELIVERY_CREATE_ONCE');
 assert.equal(INTAKE_FORM_ID,'F1Q94W');
 assert.equal(PROJECT,'mungtheland-guardian-test');
 assert.equal(RECEIPT_TYPE,'SIGNED_TALLY_CANONICAL_EVENT');
 assert.equal(RECEIPT_TAG,'DEV_TALLY_RECEIPT_V1');
 assert.equal(MAX_BODY_BYTES,256*1024);
});
test('create-once Tally JSON persists only the canonical bytes in a separate namespace',async()=>{
 const f=fakeBucket(),s=service(f),ref=reference();
 const result=await s.createOnce(ref);safe(result);
 assert.equal(result.status,'CREATED');assert.equal(result.writes,1);
 assert.equal(f.state.size,1);assert.equal(f.saved.length,1);
 const call=f.saved[0];
 assert.match(call.key,/^dev\/tally-canonical-receipts-v1\/[0-9a-f]{64}\.json$/);
 assert.equal(call.key.includes(EVENT),false);
 assert.equal(call.key.includes(SUBMISSION),false);
 assert.equal(call.key.includes('signed-contract-v1'),false);
 assert.equal(call.options.preconditionOpts.ifGenerationMatch,0);
 assert.equal(call.options.validation,'crc32c');
 assert.equal(call.options.resumable,false);
 assert.equal(call.options.metadata.contentType,'application/json');
 assert.equal(call.options.metadata.cacheControl,'no-store');
 assert.equal(call.options.metadata.metadata.receiptSchemaTag,RECEIPT_TAG);
 const verified=await s.verifyStored(ref);safe(verified);
 assert.equal(verified.status,'VERIFIED');
 assert.equal(verified.environment,'DEV');
 assert.equal(verified.immutable,true);
 assert.equal(verified.receiptType,RECEIPT_TYPE);
 assert.equal(verified.byteLength,ref.canonicalBytesLength);
 assert.equal(verified.sha256,ref.expectedSha256);
});
test('exact retry reports ALREADY_EXISTS and must be independently read back',async()=>{
 const f=fakeBucket(),s=service(f),ref=reference();
 const first=await s.createOnce(ref),second=await s.createOnce(ref);
 safe(first);safe(second);
 assert.equal(first.status,'CREATED');
 assert.equal(second.status,'ALREADY_EXISTS');assert.equal(second.writes,0);
 assert.equal(f.state.size,1);
 assert.equal((await s.verifyStored(ref)).status,'VERIFIED');
});
test('50 concurrent writes give exactly one created object with conditional precondition',async()=>{
 const f=fakeBucket(),s=service(f),ref=reference();
 const outputs=await Promise.all(Array.from({length:50},()=>s.createOnce(ref)));
 assert.equal(outputs.filter(x=>x.status==='CREATED').length,1);
 assert.equal(outputs.filter(x=>x.status==='ALREADY_EXISTS').length,49);
 assert.equal(f.state.size,1);
 assert.equal((await s.verifyStored(ref)).status,'VERIFIED');
});
test('canonical whitespace differences pass only after verified canonical normalization',async()=>{
 const obj=payload(),ref=reference(obj);
 const f=fakeBucket(),s=service(f);
 const changed={...ref,canonicalBytes:Buffer.from(JSON.stringify(obj,null,2))};
 const result=await s.createOnce(changed);safe(result);
 assert.equal(result.status,'BLOCKED');
 assert.equal(result.reason,'DEV_TALLY_RECEIPT_INPUT_UNVERIFIED');
 assert.equal(f.saved.length,0);
 const good=await s.createOnce(ref);
 assert.equal(good.status,'CREATED');
});
test('invalid source form, environment, IDs, and forged canonical metadata fail closed',async()=>{
 const f=fakeBucket(),s=service(f),ref=reference();
 const variations=[
  {environment:'PROD'},{formId:'PRzER1'},{formId:'OQGrdk'},
  {formId:'VpJWxM'},{eventId:'../invalid'},
  {submissionId:'invalid/id'},{canonicalBytesLength:1},
  {expectedSha256:'0'.repeat(64)},
  {canonicalBytes:'not a Buffer'},{canonicalBytes:Buffer.alloc(0)},
  {canonicalBytes:Buffer.alloc(MAX_BODY_BYTES+1)},
  {canonicalBytes:Buffer.from('{"bad":true}')},
  {canonicalBytes:Buffer.from([255,254,253])}
 ];
 for(const modification of variations){
  const value={...ref,...modification};
  const result=await s.createOnce(value);safe(result);
  assert.equal(result.status,'BLOCKED');
  assert.equal(result.writes,0);
 }
 assert.equal(f.saved.length,0);
});
test('payload metadata must agree with event/submission, not just caller fields',async()=>{
 const ref=reference(),f=fakeBucket(),s=service(f);
 for(const edit of [
  x=>x.data.formId='PRzER1',
  x=>x.data.submissionId='OTHER-SUBMISSION',
  x=>x.data.responseId='OTHER-RESPONSE',
  x=>x.eventId='OTHER-EVENT',
  x=>x.eventType='FORM_DELETED'
 ]){
  const obj=payload();edit(obj);
  const canonicalBytes=Buffer.from(JSON.stringify(obj));
  const changed={...ref,canonicalBytes,
   canonicalBytesLength:canonicalBytes.length,
   expectedSha256:digest(canonicalBytes)};
  const r=await s.createOnce(changed);safe(r);
  assert.equal(r.reason,'DEV_TALLY_RECEIPT_INPUT_UNVERIFIED');
 }
 assert.equal(f.saved.length,0);
});
test('receipt storage validates bucket identity, project, privacy and retention policy before write',async()=>{
 const cases=[
  meta=>{meta.name='production';},
  meta=>{meta.projectNumber='9999999999';},
  meta=>{meta.iamConfiguration.uniformBucketLevelAccess.enabled=false;},
  meta=>{meta.iamConfiguration.publicAccessPrevention='inherited';},
  meta=>{meta.retentionPolicy.isLocked=false;},
  meta=>{meta.retentionPolicy.retentionPeriod='86400';},
  meta=>{meta.retentionPolicy.retentionPeriod='NaN';}
 ];
 for(const policyChange of cases){
  const f=fakeBucket({policyChange}),r=await service(f).createOnce(reference());
  safe(r);assert.equal(r.status,'BLOCKED');
  assert.equal(r.reason,'DEV_TALLY_RECEIPT_BUCKET_POLICY_UNVERIFIED');
  assert.equal(f.saved.length,0);
 }
});
test('bucket config rejects non-DEV bucket, missing credentials routing, foreign project',()=>{
 const f=fakeBucket();
 for(const options of [
  {},{bucket:f.bucket,expectedBucketName:'production-bucket',expectedProjectNumber:PROJECT_NUMBER},
  {bucket:f.bucket,expectedBucketName:BUCKET,expectedProjectNumber:'0'},
  {bucket:f.bucket,expectedBucketName:BUCKET,expectedProjectNumber:PROJECT_NUMBER,
   projectId:'production'},
  {bucket:{name:BUCKET},expectedBucketName:BUCKET,expectedProjectNumber:PROJECT_NUMBER}
 ])assert.throws(()=>make(options),/DEV_TALLY_RECEIPT_BUCKET_NOT_CONFIGURED/);
});
test('network failure after creation returns UNKNOWN; read-back reconciles without overwrite',async()=>{
 const f=fakeBucket({failAfterWrite:true}),s=service(f),ref=reference();
 const r=await s.createOnce(ref);safe(r);
 assert.equal(r.status,'UNKNOWN');assert.equal(r.writes,null);
 assert.equal(f.state.size,1);
 const verified=await s.verifyStored(ref);safe(verified);
 assert.equal(verified.status,'VERIFIED');
 const next=await s.createOnce(ref);
 assert.equal(next.status,'ALREADY_EXISTS');assert.equal(f.state.size,1);
});
test('changed, truncated or differently signed duplicate is never reported VERIFIED',async()=>{
 const f=fakeBucket(),s=service(f),ref=reference();
 await s.createOnce(ref);
 const [entry]=f.state.values();
 for(const modification of [
  Buffer.from('changed'),
  entry.bytes.subarray(0,entry.bytes.length-1)
 ]){
  const prior=entry.bytes;entry.bytes=Buffer.from(modification);
  const r=await s.verifyStored(ref);safe(r);
  assert.equal(r.status,'BLOCKED');
  entry.bytes=prior;
 }
 const obj=payload();obj.data.fields[0].value='ALTERED RESPONSE';
 const other=reference(obj);
 const conflict=await s.createOnce(other);
 assert.equal(conflict.status,'ALREADY_EXISTS');
 const failed=await s.verifyStored(other);
 assert.equal(failed.status,'BLOCKED');
});
test('object metadata corruption, wrong generation and missing schema are rejected',async()=>{
 const f=fakeBucket(),s=service(f),ref=reference();
 await s.createOnce(ref);
 const [entry]=f.state.values();
 for(const [key,value] of [
  ['size','12'],['contentType','text/plain'],
  ['generation','0'],['metadata',{}],['contentEncoding','gzip']
 ]){
  const previous=entry[key];entry[key]=value;
  const output=await s.verifyStored(ref);safe(output);
  assert.equal(output.status,'BLOCKED');
  entry[key]=previous;
 }
});
test('unavailable object read never counts as successful preservation',async()=>{
 const f=fakeBucket({readUnavailable:true}),s=service(f),ref=reference();
 await s.createOnce(ref);
 const output=await s.verifyStored(ref);safe(output);
 assert.equal(output.status,'BLOCKED');
 assert.equal(output.reason,'DEV_TALLY_RECEIPT_READ_UNAVAILABLE');
});
test('read rejects missing or invalid reference before querying storage',async()=>{
 const f=fakeBucket(),s=service(f);
 for(const invalid of [
  {},{...reference(),expectedSha256:'nothex'},
  {...reference(),canonicalBytesLength:0},
  {...reference(),formId:'PROD'}
 ]){
  const out=await s.verifyStored(invalid);safe(out);
  assert.equal(out.reason,'DEV_TALLY_RECEIPT_READ_REFERENCE_INVALID');
 }
 assert.equal(f.saved.length,0);
});
function fakeDb(){
 const documents=new Map();let queue=Promise.resolve();
 return {projectId:PROJECT,
  collection:name=>({doc:id=>({path:name+'/'+id})}),
  runTransaction:async callback=>{
   const prev=queue;let unlock;queue=new Promise(resolve=>unlock=resolve);
   await prev;
   try{
    const pending=[];
    const tx={
     get:async ref=>({exists:documents.has(ref.path),
      data:()=>documents.get(ref.path)}),
     create:(ref,data)=>pending.push({ref,data})
    };
    const outcome=await callback(tx);
    for(const {ref,data} of pending){
     if(documents.has(ref.path))throw Error('conflict');
     documents.set(ref.path,data);
    }
    return outcome;
   }finally{unlock();}
  }
 };
}
function signed(body=payload()){
 const rawBody=Buffer.from(JSON.stringify(body));
 return {rawBody,headers:{'content-type':'application/json',
  'tally-signature':createHmac('sha256',SECRET)
   .update(JSON.stringify(body)).digest('base64')}};
}
test('new GCS adapter and existing replay ledger compose for synthetic receipt-first 204 plan only',async()=>{
 const f=fakeBucket(),s=service(f),db=fakeDb();
 const ledger=createDevTallyReplayLedger({
  db,signingSecret:SECRET,ledgerSecret:LEDGER
 });
 const plan=createDevTallyDurableReceiptPlan({
  mode:'SYNTHETIC_ONLY',signingSecret:SECRET,
  receiptPort:s,
  replayPort:{kind:'DEV_SIGNED_TALLY_REPLAY_LEDGER',
   inspectAndRecord:args=>ledger.inspectAndRecord(args)}
 });
 const message=signed();
 const first=await plan.inspect(message);
 assert.equal(first.reason,'DEV_DURABLE_CANONICAL_DELIVERY_PLAN_READY');
 assert.equal(first.wouldAcknowledge,true);
 assert.equal(first.deliveryAcknowledged,false);
 assert.equal(first.originalSignedContractArchived,false);
 assert.equal(first.paymentEligible,false);
 assert.equal(first.writes,3);
 const next=await plan.inspect(message);
 assert.equal(next.reason,'DEV_DURABLE_CANONICAL_DELIVERY_PLAN_READY');
 assert.equal(next.writes,0);
 assert.equal(next.replayDetected,true);
 assert.equal(f.state.size,1);
});
test('synthetic receipt-first flow refuses to acknowledge changed signed payload',async()=>{
 const f=fakeBucket(),s=service(f),db=fakeDb();
 const ledger=createDevTallyReplayLedger({
  db,signingSecret:SECRET,ledgerSecret:LEDGER
 });
 const plan=createDevTallyDurableReceiptPlan({
  mode:'SYNTHETIC_ONLY',signingSecret:SECRET,receiptPort:s,
  replayPort:{kind:'DEV_SIGNED_TALLY_REPLAY_LEDGER',
   inspectAndRecord:args=>ledger.inspectAndRecord(args)}
 });
 const first=await plan.inspect(signed());
 assert.equal(first.wouldAcknowledge,true);
 const altered=payload();altered.data.fields[0].value='ALTERED';
 const second=await plan.inspect(signed(altered));
 assert.equal(second.wouldAcknowledge,false);
 assert.equal(second.reason,'DEV_DURABLE_RECEIPT_NOT_VERIFIED');
 assert.equal(second.deliveryAcknowledged,false);
});
