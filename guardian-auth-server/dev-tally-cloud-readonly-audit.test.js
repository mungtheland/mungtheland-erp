'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {PROJECT,PERMISSIONS,MUST_HAVE,DISALLOWED,
 createDevTallyCloudReadOnlyAudit:make}=require('./dev-tally-cloud-readonly-audit');
const BUCKET='mungtheland-dev-tally-receipts-synthetic';
const NUMBER='123456789012';
const baseEnv=()=>({GOOGLE_CLOUD_PROJECT:PROJECT});
const policy=()=>({
 name:BUCKET,projectNumber:NUMBER,
 iamConfiguration:{
  uniformBucketLevelAccess:{enabled:true},
  publicAccessPrevention:'enforced'
 },
 retentionPolicy:{isLocked:true,retentionPeriod:String(30*24*60*60)}
});
function setup({env=baseEnv(),metadata=policy(),permissions=[...MUST_HAVE],
 bucketName=BUCKET,projectNumber=NUMBER,dbChange=null,throwMeta=false,
 throwPermissions=false,invalidResult=false}={}){
 const calls={firestore:0,metadata:0,permissions:0};
 const db={projectId:PROJECT,databaseId:'(default)',
  _settings:{ssl:true,port:443,servicePath:'firestore.googleapis.com'},
  doc:path=>({path,get:async()=>{
   calls.firestore++;
   if(invalidResult)return {exists:'false',ref:{path}};
   return {exists:false,ref:{path},data:()=>({secret:'PRIVATE_DOC_DATA'})};
  }})};
 if(dbChange)dbChange(db);
 const bucketReader={
  kind:'DEV_GCS_METADATA_IAM_READ_ONLY',
  getMetadata:async name=>{
   calls.metadata++;
   assert.equal(name,BUCKET);
   if(throwMeta)throw Error('PRIVATE_CLOUD_CREDENTIAL_ERROR');
   return metadata;
  },
  testCallerPermissions:async(name,requested)=>{
   calls.permissions++;
   assert.equal(name,BUCKET);
   assert.deepEqual(requested,PERMISSIONS);
   if(throwPermissions)throw Error('PRIVATE_GCS_IAM_ERROR');
   return permissions;
  }
 };
 return {calls,service:make({
  env,firestoreDb:db,bucketName,expectedProjectNumber:projectNumber,
  bucketReader
 }),db,bucketReader};
}
function safe(r){
 assert.equal(r.status,'DEPLOYMENT_BLOCKED');
 assert.equal(r.environment,'DEV');assert.equal(r.projectId,PROJECT);
 assert.equal(r.readOnly,true);assert.equal(r.writes,0);
 assert.equal(r.deploymentAllowed,false);
 assert.equal(r.firestoreWriteVerified,false);
 assert.equal(r.firestoreTransactionVerified,false);
 assert.equal(r.runtimeServiceIdentityVerified,false);
 assert.equal(r.runtimeIamVerified,false);
 assert.equal(r.gcsLiveWriteVerified,false);
 assert.equal(r.gcsLiveRetentionVerified,false);
 for(const name of ['webhookIngressVerified','webhookSecretVerified',
  'contractSignedVerified','erpApproved','paymentEligible','passIssuable'])
  assert.equal(r[name],false);
 const text=JSON.stringify(r);
 assert.equal(text.includes('PRIVATE_'),false);
 assert.equal(text.includes(BUCKET),false);
 assert.equal(text.includes(NUMBER),false);
}
test('readonly requested permissions are fixed and explicitly limited',()=>{
 assert.deepEqual(PERMISSIONS,[
  'storage.buckets.get','storage.objects.get','storage.objects.create',
  'storage.objects.delete','storage.objects.update','storage.buckets.update',
  'storage.buckets.delete','storage.buckets.setIamPolicy'
 ]);
 assert.deepEqual(MUST_HAVE,['storage.objects.get','storage.objects.create']);
 assert.ok(DISALLOWED.includes('storage.objects.delete'));
 assert.ok(Object.isFrozen(PERMISSIONS));
});
test('matching bucket and minimal current-caller permissions never authorize deployment',async()=>{
 const f=setup();
 const r=await f.service.inspect();safe(r);
 assert.equal(r.reason,'DEV_CLOUD_GCS_CALLER_PERMISSIONS_OBSERVED_ONLY');
 assert.equal(r.firestoreReadVerified,true);
 assert.equal(r.gcsBucketMetadataVerified,true);
 assert.equal(r.gcsBucketPolicyVerified,true);
 assert.equal(r.gcsCallerPermissionsChecked,true);
 assert.equal(r.gcsCallerRequiredPermissionsObserved,true);
 assert.equal(r.gcsCallerExcessivePermissionsObserved,false);
 assert.deepEqual(f.calls,{firestore:1,metadata:1,permissions:1});
});
test('a broad current ADC principal triggers an advisory security blocker',async()=>{
 for(const excess of DISALLOWED){
  const f=setup({permissions:[...MUST_HAVE,excess]});
  const r=await f.service.inspect();safe(r);
  assert.equal(r.reason,'DEV_CLOUD_GCS_CURRENT_CALLER_BROAD_PERMISSIONS');
  assert.equal(r.gcsCallerExcessivePermissionsObserved,true);
  assert.equal(r.runtimeIamVerified,false);
 }
});
test('caller without create or read grant is never inferred to be write-capable',async()=>{
 for(const permissions of [[],['storage.objects.get'],
  ['storage.objects.create'],['storage.buckets.get']]){
  const f=setup({permissions}),r=await f.service.inspect();safe(r);
  assert.equal(r.reason,'DEV_CLOUD_GCS_CURRENT_CALLER_PERMISSIONS_INSUFFICIENT');
  assert.equal(r.gcsCallerRequiredPermissionsObserved,false);
  assert.equal(r.gcsCallerPermissionsChecked,true);
 }
});
test('invalid, foreign and missing bucket targets never trigger GCS calls',async()=>{
 const missing=setup();
 const absent=await make({
  env:baseEnv(),firestoreDb:missing.db,bucketReader:missing.bucketReader
 }).inspect();
 safe(absent);
 assert.equal(absent.reason,'DEV_CLOUD_GCS_BUCKET_CONFIG_MISSING');
 assert.equal(missing.calls.metadata,0);
 for(const opts of [
  {bucketName:'production-receipts'},
  {bucketName:'../sandbox'},
  {bucketName:BUCKET,projectNumber:'not-a-project-number'},
  {bucketName:BUCKET,projectNumber:''}
 ]){
  const f=setup(opts);
  const r=await f.service.inspect();safe(r);
  assert.equal(f.calls.metadata,0);assert.equal(f.calls.permissions,0);
  assert.equal(r.firestoreReadVerified,true);
  assert.ok(['DEV_CLOUD_GCS_BUCKET_CONFIG_MISSING',
   'DEV_CLOUD_GCS_BUCKET_TARGET_INVALID'].includes(r.reason));
 }
});
test('cloud environment ambiguities prevent all network reads',async()=>{
 for(const change of [
  {GOOGLE_CLOUD_PROJECT:'production'},
  {GCLOUD_PROJECT:'prod'},
  {FIRESTORE_EMULATOR_HOST:'localhost:8080'},
  {GOOGLE_APPLICATION_CREDENTIALS:'C:\\private\\sa.json'},
  {MD_TEST_ATTENDANCE_FIRESTORE:'enabled'},
  {MD_TEST_ARRIVAL_WRITE:'enabled'}
 ]){
  const f=setup({env:{...baseEnv(),...change}});
  const r=await f.service.inspect();safe(r);
  assert.equal(r.reason,'DEV_CLOUD_READINESS_ENV_UNSAFE');
  assert.equal(f.calls.firestore,0);
  assert.equal(f.calls.metadata,0);
 }
});
test('wrong Firestore database, project or transport blocks all GCS inspection',async()=>{
 for(const dbChange of [
  db=>{db.projectId='production';},
  db=>{db.databaseId='secondary';},
  db=>{db._settings.ssl=false;},
  db=>{db._settings.servicePath='localhost';}
 ]){
  const f=setup({dbChange});
  const r=await f.service.inspect();safe(r);
  assert.equal(r.reason,'DEV_CLOUD_FIRESTORE_READ_NOT_VERIFIED');
  assert.equal(f.calls.metadata,0);
  assert.equal(f.calls.permissions,0);
 }
});
test('malformed Firestore response is fail-closed',async()=>{
 const f=setup({invalidResult:true});
 const r=await f.service.inspect();safe(r);
 assert.equal(r.reason,'DEV_CLOUD_FIRESTORE_READ_NOT_VERIFIED');
 assert.equal(f.calls.metadata,0);
});
test('unavailable or missing GCS bucket metadata is not treated as approved',async()=>{
 for(const opts of [
  {throwMeta:true},{metadata:null},{metadata:{}},
  {metadata:{...policy(),name:'production'}},
  {metadata:{...policy(),projectNumber:'999999999999'}}
 ]){
  const f=setup(opts),r=await f.service.inspect();safe(r);
  assert.equal(f.calls.permissions,0);
  assert.equal(r.gcsBucketPolicyVerified,false);
  assert.ok(['DEV_CLOUD_GCS_BUCKET_METADATA_UNAVAILABLE',
   'DEV_CLOUD_GCS_BUCKET_IDENTITY_UNVERIFIED'].includes(r.reason));
 }
});
test('GCS bucket public, unlocked, or insufficient retention is blocked',async()=>{
 const cases=[
  x=>{x.iamConfiguration.publicAccessPrevention='inherited';},
  x=>{x.iamConfiguration.uniformBucketLevelAccess.enabled=false;},
  x=>{x.retentionPolicy.isLocked=false;},
  x=>{x.retentionPolicy.retentionPeriod='86400';},
  x=>{x.retentionPolicy.retentionPeriod='NaN';}
 ];
 for(const mutate of cases){
  const metadata=policy();mutate(metadata);
  const f=setup({metadata}),r=await f.service.inspect();safe(r);
  assert.equal(r.reason,'DEV_CLOUD_GCS_BUCKET_POLICY_NOT_APPROVED');
  assert.equal(r.gcsBucketMetadataVerified,true);
  assert.equal(r.gcsBucketPolicyVerified,false);
  assert.equal(f.calls.permissions,0);
 }
});
test('unavailable current-caller IAM read does not imply denied or granted permissions',async()=>{
 const f=setup({throwPermissions:true});
 const r=await f.service.inspect();safe(r);
 assert.equal(r.reason,'DEV_CLOUD_GCS_CALLER_PERMISSIONS_UNAVAILABLE');
 assert.equal(r.gcsCallerPermissionsChecked,false);
 assert.equal(r.gcsCallerRequiredPermissionsObserved,false);
});
test('malformed, duplicated and extra permissions fail closed',async()=>{
 for(const permissions of [
  null,'storage.objects.get',['storage.objects.get','storage.objects.get'],
  ['storage.objects.get','secret.unknown'],[null]
 ]){
  const f=setup({permissions}),r=await f.service.inspect();safe(r);
  assert.equal(r.reason,'DEV_CLOUD_GCS_CALLER_PERMISSIONS_MALFORMED');
  assert.equal(r.gcsCallerPermissionsChecked,false);
 }
});
test('no server signer, Tally or Cloud Run state is ever inferred from bucket IAM',async()=>{
 const f=setup({permissions:[...PERMISSIONS]});
 const r=await f.service.inspect();safe(r);
 assert.equal(r.gcsCallerPermissionsChecked,true);
 assert.equal(r.runtimeServiceIdentityVerified,false);
 assert.equal(r.webhookSecretVerified,false);
 assert.equal(r.deploymentAllowed,false);
});
test('cannot instantiate with an unrestricted or writing reader',()=>{
 assert.throws(()=>make({}),/DEV_CLOUD_READINESS_READ_ONLY_READER_REQUIRED/);
 const f=setup();
 assert.throws(()=>make({bucketReader:{kind:'GCS_WRITE_ADAPTER',
  getMetadata:()=>{},testCallerPermissions:()=>{}}}),
  /DEV_CLOUD_READINESS_READ_ONLY_READER_REQUIRED/);
 assert.equal(f.bucketReader.kind,'DEV_GCS_METADATA_IAM_READ_ONLY');
});
