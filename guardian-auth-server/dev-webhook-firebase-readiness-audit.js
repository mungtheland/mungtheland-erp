'use strict';
// Explicit one-shot Windows/ADC diagnostic. Never starts an HTTP listener,
// provisions Firestore, creates a webhook, reads customer collections, writes
// documents, or logs raw ADC failures.
const {randomUUID}=require('node:crypto');
const {PROJECT,DATABASE,checkEnv,
 createDevWebhookFirebaseReadiness}=require('./dev-webhook-firebase-readiness');
async function main(){
 if(process.argv.length!==2)throw Error('DEV_WEBHOOK_READINESS_ARGUMENTS_REJECTED');
 if(!checkEnv(process.env))throw Error('DEV_WEBHOOK_FIREBASE_ENV_UNSAFE');
 const {initializeApp,applicationDefault,deleteApp}=require('firebase-admin/app');
 const {getFirestore}=require('firebase-admin/firestore');
 const app=initializeApp({credential:applicationDefault(),projectId:PROJECT},
  'dev-webhook-readiness-'+randomUUID());
 try{
  const db=getFirestore(app,DATABASE);
  const readiness=createDevWebhookFirebaseReadiness({env:process.env,db});
  const output=await readiness.inspect();
  if(output.environment!=='DEV'||output.status!=='NEEDS_REVIEW'||
     output.readOnly!==true||output.writes!==0||
     output.firestoreWriteVerified!==false||
     output.firestoreTransactionVerified!==false||
     output.replayLedgerReady!==false||
     output.archiveWriteAuthorized!==false||
     output.paymentEligible!==false||output.passIssuable!==false)
   throw Error('DEV_WEBHOOK_READINESS_UNSAFE_RESULT');
  process.stdout.write(JSON.stringify(output)+'\n');
  process.stdout.write('DEV_WEBHOOK_FIREBASE_READ_AUDIT_COMPLETE; no writes\n');
  if(output.firestoreReadVerified!==true)process.exitCode=2;
 }finally{await deleteApp(app);}
}
if(require.main===module)main().catch(error=>{
 const raw=String(error?.message||'');
 const code=/^DEV_[A-Z0-9_]+$/.test(raw)?raw:'DEV_WEBHOOK_FIREBASE_READ_AUDIT_FAILED';
 process.stderr.write('DEV_WEBHOOK_FIREBASE_READ_AUDIT_FAILED '+code+'; no writes\n');
 process.exitCode=1;
});
module.exports={main};
