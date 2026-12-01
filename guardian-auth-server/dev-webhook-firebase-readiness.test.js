'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {PROJECT,DATABASE,PROBE_PATH,checkEnv,checkDb,createDevWebhookFirebaseReadiness:make}=
 require('./dev-webhook-firebase-readiness');
const clean=()=>({GOOGLE_CLOUD_PROJECT:PROJECT});
function mock({dbChange={},settingsChange={},badRef=false,failRead=false,
 badSnapshot=false}={}){
 let gets=0,refs=[];
 const db={
  projectId:PROJECT,databaseId:DATABASE,
  _settings:{ssl:true,servicePath:'firestore.googleapis.com',port:443},
  doc:path=>{
   refs.push(path);
   if(badRef)return {path:'other/probe',get:async()=>{gets++;return {};}};
   return {path,get:async()=>{
    gets++;
    if(failRead)throw Error('SECRET: fake private credential failure');
    if(badSnapshot)return {exists:'false',ref:{path}};
    return {exists:false,ref:{path},data:()=>({secret:'SECRET_DATA'})};
   }};
  },
  ...dbChange
 };
 Object.assign(db._settings,settingsChange);
 return {db,refs,getCount:()=>gets};
}
function safe(r){
 assert.equal(r.status,'NEEDS_REVIEW');
 assert.equal(r.readOnly,true);assert.equal(r.writes,0);
 assert.equal(r.environment,'DEV');
 for(const key of ['firestoreWriteVerified','firestoreTransactionVerified',
 'webhookIngressVerified','webhookSecretVerified','replayLedgerReady',
 'archiveWriteAuthorized','contractSignedVerified','erpApproved',
 'paymentEligible','passIssuable'])assert.equal(r[key],false);
 assert.equal(JSON.stringify(r).includes('SECRET'),false);
 assert.equal('probeExists' in r,false);
}
test('Firestore DEV read can succeed without granting webhook or write readiness',async()=>{
 const f=mock(),r=await make({env:clean(),db:f.db}).inspect();
 safe(r);assert.equal(r.reason,'DEV_FIRESTORE_READ_REACHABLE_ONLY');
 assert.equal(r.firestoreReadVerified,true);
 assert.deepEqual(f.refs,[PROBE_PATH]);assert.equal(f.getCount(),1);
});
test('wrong project or production-like settings refuse all reads',async()=>{
 const changes=[
  {GOOGLE_CLOUD_PROJECT:'production'},
  {GCLOUD_PROJECT:'production'}, {GCP_PROJECT:'production'},
  {FIRESTORE_EMULATOR_HOST:'localhost:8080'},
  {FIREBASE_AUTH_EMULATOR_HOST:'localhost:9099'},
  {FIREBASE_CONFIG:'{}'}, {NODE_ENV:'production'},
  {GOOGLE_APPLICATION_CREDENTIALS:'C:\\temp\\service-account.json'},
  {MD_TEST_ATTENDANCE_FIRESTORE:'enabled'},
  {MD_TEST_ATTENDANCE_PERSIST:'enabled'},
  {MD_TEST_ARRIVAL_WRITE:'enabled'}
 ];
 for(const change of changes){
  const f=mock(),r=await make({env:{...clean(),...change},db:f.db}).inspect();
  safe(r);assert.equal(r.reason,'DEV_WEBHOOK_FIREBASE_ENV_UNSAFE');
  assert.equal(f.getCount(),0);
 }
});
test('missing project environment or missing connection fails closed',async()=>{
 const f=mock();
 for(const env of [undefined,{}, {GOOGLE_CLOUD_PROJECT:''}]){
  const r=await make({env,db:f.db}).inspect();safe(r);
  assert.equal(r.reason,'DEV_WEBHOOK_FIREBASE_ENV_UNSAFE');
 }
 assert.equal(f.getCount(),0);
});
test('cross-project or different database cannot be read',async()=>{
 for(const change of [{projectId:'production'},{databaseId:'(other)'},
  {doc:undefined}]){
  const f=mock({dbChange:change}),r=await make({env:clean(),db:f.db}).inspect();
  safe(r);assert.equal(r.reason,'DEV_WEBHOOK_FIREBASE_TARGET_UNVERIFIED');
  assert.equal(f.getCount(),0);
 }
});
test('insecure client host, port or TLS is rejected',async()=>{
 for(const setting of [{ssl:false},{servicePath:'localhost'},
  {port:8080}]){
  const f=mock({settingsChange:setting});
  const r=await make({env:clean(),db:f.db}).inspect();safe(r);
  assert.equal(r.reason,'DEV_WEBHOOK_FIREBASE_TARGET_UNVERIFIED');
  assert.equal(f.getCount(),0);
 }
});
test('unexpected probe document reference is rejected before querying',async()=>{
 const f=mock({badRef:true}),r=await make({env:clean(),db:f.db}).inspect();
 safe(r);assert.equal(r.reason,'DEV_WEBHOOK_FIREBASE_PROBE_UNTRUSTED');
 assert.equal(f.getCount(),0);
});
test('Firestore probe read errors never leak credentials or become ready',async()=>{
 const f=mock({failRead:true}),r=await make({env:clean(),db:f.db}).inspect();
 safe(r);assert.equal(r.reason,'DEV_WEBHOOK_FIREBASE_READ_UNAVAILABLE');
 assert.equal(r.firestoreReadVerified,false);assert.equal(f.getCount(),1);
});
test('malformed Firestore result is rejected and never returns document contents',async()=>{
 const f=mock({badSnapshot:true}),r=await make({env:clean(),db:f.db}).inspect();
 safe(r);assert.equal(r.reason,'DEV_WEBHOOK_FIREBASE_READ_UNTRUSTED');
});
test('a present probe does not leak its presence or contents',async()=>{
 const f=mock({dbChange:{doc:path=>({
  path,get:async()=>({exists:true,ref:{path},data:()=>({name:'SECRET_PERSON'})})
 })}});
 const r=await make({env:clean(),db:f.db}).inspect();safe(r);
 assert.equal(r.firestoreReadVerified,true);
 assert.equal(JSON.stringify(r).includes('PERSON'),false);
});
test('configuration predicates do not turn into write credentials',()=>{
 assert.equal(checkEnv(clean()),true);
 assert.equal(checkDb(mock().db),true);
 assert.equal(checkDb(null),false);
 assert.equal(PROJECT,'mungtheland-guardian-test');
 assert.equal(DATABASE,'(default)');
 assert.equal(PROBE_PATH,'dev_tally_webhook_readiness_v1/connectivity-probe');
});
