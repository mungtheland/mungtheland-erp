'use strict';
// DEV-only, read-only Firestore connectivity preflight for Tally webhook replay.
// Does not test transaction WRITE permission, create resources or enable ingress.
// A successfully read missing probe document still only proves read connectivity.
const PROJECT='mungtheland-guardian-test';
const DATABASE='(default)';
const PROBE_PATH='dev_tally_webhook_readiness_v1/connectivity-probe';
const report=(reason,detail={})=>Object.freeze({
 status:'NEEDS_REVIEW',reason,environment:'DEV',
 readOnly:true,writes:0,firestoreReadVerified:false,
 firestoreWriteVerified:false,firestoreTransactionVerified:false,
 webhookIngressVerified:false,webhookSecretVerified:false,
 replayLedgerReady:false,archiveWriteAuthorized:false,
 contractSignedVerified:false,erpApproved:false,
 paymentEligible:false,passIssuable:false,...detail
});
function checkEnv(env){
 if(!env||env.GOOGLE_CLOUD_PROJECT!==PROJECT||
    (env.GCLOUD_PROJECT&&env.GCLOUD_PROJECT!==PROJECT)||
    (env.GCP_PROJECT&&env.GCP_PROJECT!==PROJECT)||
    env.FIRESTORE_EMULATOR_HOST||env.FIREBASE_AUTH_EMULATOR_HOST||
    env.FIREBASE_CONFIG||env.NODE_ENV==='production'||
    env.GOOGLE_APPLICATION_CREDENTIALS||
    env.MD_TEST_ARRIVAL_WRITE==='enabled'||
    env.MD_TEST_ATTENDANCE_PERSIST==='enabled'||
    env.MD_TEST_ATTENDANCE_FIRESTORE==='enabled')
  return false;
 return true;
}
function checkDb(db){
 const settings=db?._settings;
 return db?.projectId===PROJECT&&db.databaseId===DATABASE&&
  !!settings&&
  (settings.ssl===undefined||settings.ssl===true)&&
  (settings.servicePath===undefined||
   settings.servicePath==='firestore.googleapis.com')&&
  (settings.port===undefined||settings.port===443)&&
  typeof db.doc==='function';
}
function createDevWebhookFirebaseReadiness({env,db}={}){
 return Object.freeze({async inspect(){
  if(!checkEnv(env))return report('DEV_WEBHOOK_FIREBASE_ENV_UNSAFE');
  if(!checkDb(db))return report('DEV_WEBHOOK_FIREBASE_TARGET_UNVERIFIED');
  let ref;
  try{ref=db.doc(PROBE_PATH);}
  catch(_){return report('DEV_WEBHOOK_FIREBASE_READ_UNAVAILABLE');}
  if(!ref||ref.path!==PROBE_PATH||typeof ref.get!=='function')
   return report('DEV_WEBHOOK_FIREBASE_PROBE_UNTRUSTED');
  let snapshot;
  try{snapshot=await ref.get();}
  catch(_){return report('DEV_WEBHOOK_FIREBASE_READ_UNAVAILABLE');}
  if(typeof snapshot?.exists!=='boolean'||snapshot.ref?.path!==PROBE_PATH)
   return report('DEV_WEBHOOK_FIREBASE_READ_UNTRUSTED');
  // Does not expose existence, contents, user identity, credentials or paths.
  return report('DEV_FIRESTORE_READ_REACHABLE_ONLY',{
   firestoreReadVerified:true
  });
 }});
}
module.exports={PROJECT,DATABASE,PROBE_PATH,checkEnv,checkDb,createDevWebhookFirebaseReadiness};
