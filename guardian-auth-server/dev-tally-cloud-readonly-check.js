'use strict';
// One-shot Windows/ADC DEV cloud IAM posture audit. READ-ONLY requests only:
// Firestore fixed document get, GCS buckets.get and buckets.testIamPermissions.
// Never creates buckets, locks retention, grants permissions, saves files,
// changes Tally, issues passes, or exposes ADC secrets or respondent data.
const {randomUUID}=require('node:crypto');
const {checkEnv}=require('./dev-webhook-firebase-readiness');
const {PROJECT,createDevTallyCloudReadOnlyAudit}=
 require('./dev-tally-cloud-readonly-audit');
async function main(){
 if(process.argv.length!==2)
  throw Error('DEV_CLOUD_READONLY_AUDIT_ARGUMENTS_REJECTED');
 const env=process.env;
 if(!checkEnv(env))throw Error('DEV_CLOUD_READINESS_ENV_UNSAFE');
 const {initializeApp,applicationDefault,deleteApp}=
  require('firebase-admin/app');
 const {getFirestore}=require('firebase-admin/firestore');
 const {google}=require('googleapis');
 const app=initializeApp({credential:applicationDefault(),projectId:PROJECT},
  'dev-tally-cloud-iam-readonly-'+randomUUID());
 try{
  const db=getFirestore(app,'(default)');
  const auth=new google.auth.GoogleAuth({
   scopes:['https://www.googleapis.com/auth/cloud-platform.read-only']
  });
  const storage=google.storage({version:'v1',auth});
  const bucketReader=Object.freeze({
   kind:'DEV_GCS_METADATA_IAM_READ_ONLY',
   getMetadata:async bucket=>(await storage.buckets.get({
    bucket,projection:'full'
   })).data,
   testCallerPermissions:async(bucket,permissions)=>{
    const response=await storage.buckets.testIamPermissions({
     bucket,permissions
    });
    return response.data?.permissions;
   }
  });
  const inspection=createDevTallyCloudReadOnlyAudit({
   env,firestoreDb:db,
   bucketName:env.MD_DEV_TALLY_RECEIPT_BUCKET,
   expectedProjectNumber:env.MD_DEV_TALLY_PROJECT_NUMBER,
   bucketReader
  });
  const result=await inspection.inspect();
  if(result.status!=='DEPLOYMENT_BLOCKED'||result.deploymentAllowed!==false||
     result.writes!==0||result.runtimeIamVerified!==false||
     result.firestoreWriteVerified!==false||
     result.gcsLiveWriteVerified!==false||
     result.contractSignedVerified!==false||result.passIssuable!==false)
   throw Error('DEV_CLOUD_READINESS_RESULT_UNSAFE');
  process.stdout.write(JSON.stringify(result)+'\n');
  process.stdout.write('DEV_CLOUD_READONLY_AUDIT_COMPLETE; no writes; deployment blocked\n');
  if(!result.firestoreReadVerified)process.exitCode=2;
 }finally{await deleteApp(app);}
}
if(require.main===module)main().catch(error=>{
 const code=/^DEV_[A-Z0-9_]+$/.test(error?.message||'')?
  error.message:'DEV_CLOUD_READONLY_AUDIT_FAILED';
 process.stderr.write(code+'; no writes; deployment blocked\n');
 process.exitCode=1;
});
module.exports={main};
