'use strict';
// DEV-only, read-only posture check of CURRENT ADC caller and a NAMED bucket.
// Not proof of the future Cloud Run runtime identity, Firestore writes, or deploy readiness.
// This module creates/deletes NO resources and never tests writes by making them.
const {checkEnv,createDevWebhookFirebaseReadiness}=require('./dev-webhook-firebase-readiness');
const {MIN_TECHNICAL_RETENTION_SECONDS}=require('./dev-tally-gcs-receipt-store');
const PROJECT='mungtheland-guardian-test';
const BUCKET_NAME=/^mungtheland-dev-tally-receipts-[a-z0-9-]{3,60}$/;
const PROJECT_NUMBER=/^[1-9][0-9]{5,20}$/;
const PERMISSIONS=Object.freeze([
 'storage.buckets.get',
 'storage.objects.get',
 'storage.objects.create',
 'storage.objects.delete',
 'storage.objects.update',
 'storage.buckets.update',
 'storage.buckets.delete',
 'storage.buckets.setIamPolicy'
]);
const MUST_HAVE=Object.freeze(['storage.objects.get','storage.objects.create']);
const DISALLOWED=Object.freeze([
 'storage.objects.delete','storage.objects.update',
 'storage.buckets.update','storage.buckets.delete','storage.buckets.setIamPolicy'
]);
const output=(reason,extra={})=>Object.freeze({
 status:'DEPLOYMENT_BLOCKED',reason,environment:'DEV',projectId:PROJECT,
 readOnly:true,writes:0,
 firestoreReadVerified:false,firestoreWriteVerified:false,
 firestoreTransactionVerified:false,gcsBucketMetadataVerified:false,
 gcsBucketPolicyVerified:false,gcsCallerPermissionsChecked:false,
 gcsCallerRequiredPermissionsObserved:false,
 gcsCallerExcessivePermissionsObserved:false,
 runtimeServiceIdentityVerified:false,runtimeIamVerified:false,
 gcsLiveWriteVerified:false,gcsLiveRetentionVerified:false,
 webhookIngressVerified:false,webhookSecretVerified:false,
 contractSignedVerified:false,erpApproved:false,
 paymentEligible:false,passIssuable:false,
 deploymentAllowed:false,...extra
});
function bucketPolicy(meta,expectedName,number){
 return meta?.name===expectedName&&
   String(meta.projectNumber||'')===number&&
   meta.iamConfiguration?.uniformBucketLevelAccess?.enabled===true&&
   meta.iamConfiguration?.publicAccessPrevention==='enforced'&&
   meta.retentionPolicy?.isLocked===true&&
   Number.isSafeInteger(Number(meta.retentionPolicy.retentionPeriod))&&
   Number(meta.retentionPolicy.retentionPeriod)>=MIN_TECHNICAL_RETENTION_SECONDS;
}
function createDevTallyCloudReadOnlyAudit({
 env,firestoreDb,bucketName,expectedProjectNumber,bucketReader
}={}){
 if(bucketReader?.kind!=='DEV_GCS_METADATA_IAM_READ_ONLY'||
   typeof bucketReader.getMetadata!=='function'||
   typeof bucketReader.testCallerPermissions!=='function')
  throw Error('DEV_CLOUD_READINESS_READ_ONLY_READER_REQUIRED');
 return Object.freeze({async inspect(){
  if(!checkEnv(env))return output('DEV_CLOUD_READINESS_ENV_UNSAFE');
  const firestore=await createDevWebhookFirebaseReadiness({
   env,db:firestoreDb
  }).inspect();
  if(firestore?.reason!=='DEV_FIRESTORE_READ_REACHABLE_ONLY'||
     firestore.firestoreReadVerified!==true||firestore.writes!==0||
     firestore.firestoreWriteVerified!==false)
   return output('DEV_CLOUD_FIRESTORE_READ_NOT_VERIFIED');
  const flags={firestoreReadVerified:true};
  // No name/project number known: do not enumerate or infer a bucket.
  if(bucketName===undefined||expectedProjectNumber===undefined)
   return output('DEV_CLOUD_GCS_BUCKET_CONFIG_MISSING',flags);
  if(typeof bucketName!=='string'||!BUCKET_NAME.test(bucketName)||
     typeof expectedProjectNumber!=='string'||
     !PROJECT_NUMBER.test(expectedProjectNumber))
   return output('DEV_CLOUD_GCS_BUCKET_TARGET_INVALID',flags);
  let meta;
  try{meta=await bucketReader.getMetadata(bucketName);}
  catch(_){return output('DEV_CLOUD_GCS_BUCKET_METADATA_UNAVAILABLE',flags);}
  if(meta?.name!==bucketName||
     String(meta?.projectNumber||'')!==expectedProjectNumber)
   return output('DEV_CLOUD_GCS_BUCKET_IDENTITY_UNVERIFIED',flags);
  const idFlags={...flags,gcsBucketMetadataVerified:true};
  if(!bucketPolicy(meta,bucketName,expectedProjectNumber))
   return output('DEV_CLOUD_GCS_BUCKET_POLICY_NOT_APPROVED',idFlags);
  const secured={...idFlags,gcsBucketPolicyVerified:true};
  let permissions;
  try{
   permissions=await bucketReader.testCallerPermissions(bucketName,[...PERMISSIONS]);
  }catch(_){return output('DEV_CLOUD_GCS_CALLER_PERMISSIONS_UNAVAILABLE',secured);}
  if(!Array.isArray(permissions)||
     !permissions.every(x=>typeof x==='string'&&PERMISSIONS.includes(x))||
     new Set(permissions).size!==permissions.length)
   return output('DEV_CLOUD_GCS_CALLER_PERMISSIONS_MALFORMED',secured);
  const held=new Set(permissions);
  const granted=MUST_HAVE.every(p=>held.has(p));
  const excess=DISALLOWED.some(p=>held.has(p));
  const evidence={...secured,gcsCallerPermissionsChecked:true,
   gcsCallerRequiredPermissionsObserved:granted,
   gcsCallerExcessivePermissionsObserved:excess};
  if(excess)return output('DEV_CLOUD_GCS_CURRENT_CALLER_BROAD_PERMISSIONS',evidence);
  if(!granted)return output('DEV_CLOUD_GCS_CURRENT_CALLER_PERMISSIONS_INSUFFICIENT',evidence);
  // An ADC desktop user's permissions cannot be extrapolated to the future
  // Cloud Run service identity; no live IAM, secret or object writes verified.
  return output('DEV_CLOUD_GCS_CALLER_PERMISSIONS_OBSERVED_ONLY',evidence);
 }});
}
module.exports={PROJECT,BUCKET_NAME,PERMISSIONS,MUST_HAVE,DISALLOWED,
 createDevTallyCloudReadOnlyAudit};
