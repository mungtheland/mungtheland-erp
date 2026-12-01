'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createHash,createHmac}=require('node:crypto');
const {createDevTallyReplayLedger}=require('./dev-tally-webhook-replay-ledger');
const {createDevTallyDurableReceiptPlan:make,PROJECT,INTAKE_FORM_ID}=
 require('./dev-tally-durable-receipt-plan');
const SECRET='synthetic-secret-for-tally-webhook-plan';
const LEDGER_KEY='synthetic-independent-ledger-key-not-for-production';
const ID='TEST-DEV-RESPONSE-001';
const sha=b=>createHash('sha256').update(b).digest('hex');
const payload=(eventId='TEST-EVENT-001',submissionId=ID)=>({
 eventId,eventType:'FORM_RESPONSE',createdAt:'2026-12-08T10:00:00Z',
 data:{formId:INTAKE_FORM_ID,responseId:submissionId,submissionId,
  createdAt:'2026-12-08T09:59:59Z',
  fields:[{key:'synthetic',type:'INPUT_TEXT',value:'PRIVATE_TEST_PERSON_NEVER_LOG'}]}
});
function request(obj=payload(),format=false){
 const rawBody=Buffer.from(JSON.stringify(obj, null, format?2:0),'utf8');
 const signature=createHmac('sha256',SECRET)
  .update(JSON.stringify(obj)).digest('base64');
 return {headers:{'content-type':'application/json',
  'tally-signature':signature},rawBody};
}
function database({throwAfterCommitOnce=false,throwBeforeCommit=false}={}){
 const objects=new Map();
 let queue=Promise.resolve(),transactions=0;
 return {db:{
  projectId:PROJECT,
  collection:name=>({doc:id=>({path:name+'/'+id})}),
  runTransaction:async fn=>{
   const previous=queue;let unlock;queue=new Promise(r=>unlock=r);
   await previous;
   const staged=[];
   try{
    transactions++;
    const tx={
     get:async ref=>({exists:objects.has(ref.path),
      data:()=>objects.get(ref.path)}),
     create:(ref,value)=>{if(objects.has(ref.path))throw Error('EXISTS');
      staged.push([ref.path,value]);}
    };
    const value=await fn(tx);
    if(throwBeforeCommit)throw Error('PRIVATE_ERROR_BEFORE_COMMIT');
    for(const [p,v] of staged)objects.set(p,v);
    if(throwAfterCommitOnce){throwAfterCommitOnce=false;
     throw Error('PRIVATE_ERROR_AFTER_COMMIT');}
    return value;
   }finally{unlock();}
  }
 },objects,getTransactions:()=>transactions};
}
function receiptPort({
 alwaysFail=false,unknownAfterWrite=false,unavailableRead=false,
 failSecondRead=false,misleadingHash=false
}={}){
 const store=new Map(),calls={writes:0,reads:0};
 const port={
  kind:'DEV_CANONICAL_TALLY_DELIVERY_CREATE_ONCE',
  async createOnce({eventId,submissionId,formId,canonicalBytes}){
   calls.writes++;
   if(alwaysFail)return {status:'BLOCKED',writes:0};
   const key=formId+'|'+eventId+'|'+submissionId;
   if(store.has(key))return {status:'ALREADY_EXISTS',writes:0};
   store.set(key,Buffer.from(canonicalBytes));
   if(unknownAfterWrite)return {status:'UNKNOWN',writes:null};
   return {status:'CREATED',writes:1};
  },
  async verifyStored(ref){
   calls.reads++;
   if(unavailableRead||(failSecondRead&&calls.reads===2))
    throw Error('PRIVATE_STORE_UNAVAILABLE');
   const data=store.get(ref.formId+'|'+ref.eventId+'|'+ref.submissionId);
   if(!data)return {status:'ABSENT'};
   return {status:'VERIFIED',environment:'DEV',
    receiptType:'SIGNED_TALLY_CANONICAL_EVENT',immutable:true,
    byteLength:data.length,sha256:misleadingHash?'0'.repeat(64):sha(data)};
  }
 };
 return {port,store,calls};
}
function setup({storeOptions={},dbOptions={}}={}){
 const receipt=receiptPort(storeOptions),db=database(dbOptions);
 const ledger=createDevTallyReplayLedger({
  db:db.db,signingSecret:SECRET,ledgerSecret:LEDGER_KEY});
 const service=make({
  mode:'SYNTHETIC_ONLY',signingSecret:SECRET,receiptPort:receipt.port,
  replayPort:{kind:'DEV_SIGNED_TALLY_REPLAY_LEDGER',
   inspectAndRecord:input=>ledger.inspectAndRecord(input)}
 });
 return {service,receipt,db};
}
function safe(x){
 assert.equal(x.environment,'DEV');assert.equal(x.syntheticOnly,true);
 assert.equal(x.deliveryAcknowledged,false);
 for(const k of ['originalSignedContractArchived','submissionTermsCaptured',
   'signerIdentityVerified','contractSignedVerified','archiveWriteAuthorized',
   'erpApproved','paymentEligible','passIssuable'])assert.equal(x[k],false);
 const json=JSON.stringify(x);
 assert.equal(json.includes('PRIVATE_TEST_PERSON_NEVER_LOG'),false);
 assert.equal(json.includes(SECRET),false);
 assert.equal(json.includes(LEDGER_KEY),false);
}
test('signed canonical Tally delivery stored and replay ledger committed before simulated ack',async()=>{
 const f=setup(),x=await f.service.inspect(request());safe(x);
 assert.equal(x.status,'PLAN_ONLY');
 assert.equal(x.reason,'DEV_DURABLE_CANONICAL_DELIVERY_PLAN_READY');
 assert.equal(x.simulatedHttpStatus,204);
 assert.equal(x.wouldAcknowledge,true);assert.equal(x.deliveryAcknowledged,false);
 assert.equal(x.receiptVerified,true);assert.equal(x.replayLedgerVerified,true);
 assert.equal(x.writes,3);
 assert.equal(f.receipt.store.size,1);assert.equal(f.receipt.calls.reads,2);
 assert.equal(f.db.objects.size,2);
});
test('exact retry retains single receipt and two ledger records, with no new writes',async()=>{
 const f=setup(),msg=request();
 await f.service.inspect(msg);
 const x=await f.service.inspect(msg);safe(x);
 assert.equal(x.wouldAcknowledge,true);
 assert.equal(x.writes,0);assert.equal(x.replayDetected,true);
 assert.equal(f.receipt.store.size,1);assert.equal(f.db.objects.size,2);
});
test('whitespace-only JSON wire differences produce same signed canonical receipt',async()=>{
 const f=setup();
 await f.service.inspect(request(payload(),false));
 const x=await f.service.inspect(request(payload(),true));safe(x);
 assert.equal(x.wouldAcknowledge,true);
 assert.equal(x.replayDetected,true);
 assert.equal(f.receipt.store.size,1);
});
test('40 concurrent deliveries generate one receipt and two ledger records',async()=>{
 const f=setup(),msg=request();
 const result=await Promise.all(Array.from({length:40},()=>f.service.inspect(msg)));
 for(const x of result){safe(x);assert.equal(x.wouldAcknowledge,true);}
 assert.equal(result.filter(x=>x.writes===3).length,1);
 assert.equal(result.filter(x=>x.writes===0).length,39);
 assert.equal(f.receipt.store.size,1);assert.equal(f.db.objects.size,2);
});
test('invalid signature and unrelated form never reach receipt or Firestore',async()=>{
 const f=setup(),msg=request();
 const candidates=[
  {...msg,headers:{...msg.headers,'tally-signature':'incorrect'}},
  {...msg,headers:{'content-type':'application/json'}},
  request({...payload(),data:{...payload().data,formId:'PRzER1'}}),
  request({...payload(),data:{...payload().data,formId:'OQGrdk'}}),
  request({...payload(),data:{...payload().data,formId:'VpJWxM'}})
 ];
 for(const input of candidates){
  const x=await f.service.inspect(input);safe(x);
  assert.equal(x.wouldAcknowledge,false);
  assert.equal(x.reason,'DEV_DURABLE_TALLY_SIGNATURE_UNVERIFIED');
 }
 assert.equal(f.receipt.calls.writes,0);assert.equal(f.db.getTransactions(),0);
});
test('storage denied means no replay ledger and no simulated acknowledgement',async()=>{
 const f=setup({storeOptions:{alwaysFail:true}});
 const x=await f.service.inspect(request());safe(x);
 assert.equal(x.wouldAcknowledge,false);
 assert.equal(x.reason,'DEV_DURABLE_RECEIPT_NOT_RECORDED');
 assert.equal(f.db.getTransactions(),0);
});
test('unknown storage write may be reconciled by independent read-back',async()=>{
 const f=setup({storeOptions:{unknownAfterWrite:true}});
 const x=await f.service.inspect(request());safe(x);
 assert.equal(x.wouldAcknowledge,true);
 assert.equal(x.writes,null);
 assert.equal(f.receipt.store.size,1);assert.equal(f.db.objects.size,2);
});
test('unknown write with no trusted read-back cannot be acknowledged',async()=>{
 const f=setup({storeOptions:{unknownAfterWrite:true,unavailableRead:true}});
 const x=await f.service.inspect(request());safe(x);
 assert.equal(x.wouldAcknowledge,false);
 assert.equal(x.reason,'DEV_DURABLE_RECEIPT_NOT_VERIFIED');
 assert.equal(f.db.objects.size,0);
});
test('mismatched stored digest prevents ledger transaction',async()=>{
 const f=setup({storeOptions:{misleadingHash:true}});
 const x=await f.service.inspect(request());safe(x);
 assert.equal(x.wouldAcknowledge,false);
 assert.equal(x.reason,'DEV_DURABLE_RECEIPT_NOT_VERIFIED');
 assert.equal(f.db.objects.size,0);
});
test('post-transaction failed archive read means no simulated acknowledgement',async()=>{
 const f=setup({storeOptions:{failSecondRead:true}});
 const x=await f.service.inspect(request());safe(x);
 assert.equal(x.wouldAcknowledge,false);
 assert.equal(x.reason,'DEV_DURABLE_RECEIPT_POSTCHECK_UNAVAILABLE');
 assert.equal(f.db.objects.size,2);
});
test('ambiguous Firestore commit is not acknowledged; retry can reconcile duplicate',async()=>{
 const f=setup({dbOptions:{throwAfterCommitOnce:true}}),msg=request();
 const first=await f.service.inspect(msg);safe(first);
 assert.equal(first.wouldAcknowledge,false);
 assert.equal(first.reason,'DEV_DURABLE_REPLAY_NOT_CONFIRMED');
 assert.equal(f.db.objects.size,2);
 const second=await f.service.inspect(msg);safe(second);
 assert.equal(second.wouldAcknowledge,true);
 assert.equal(second.replayDetected,true);
 assert.equal(second.writes,0);
});
test('signed conflicting event for same submission ID cannot be acknowledged',async()=>{
 const f=setup();
 const a=await f.service.inspect(request(payload('EVENT-A','SAME-SUB')));safe(a);
 assert.equal(a.wouldAcknowledge,true);
 const b=await f.service.inspect(request(payload('EVENT-B','SAME-SUB')));safe(b);
 assert.equal(b.wouldAcknowledge,false);
 assert.equal(b.reason,'DEV_DURABLE_REPLAY_NOT_CONFIRMED');
 assert.equal(f.db.objects.size,2);
});
test('signed event ID with different submission ID cannot be acknowledged',async()=>{
 const f=setup();
 await f.service.inspect(request(payload('SAME-EVENT','SUB-A')));
 const x=await f.service.inspect(request(payload('SAME-EVENT','SUB-B')));safe(x);
 assert.equal(x.wouldAcknowledge,false);
 assert.equal(x.reason,'DEV_DURABLE_REPLAY_NOT_CONFIRMED');
});
test('payload changes with same event ID and submission ID are rejected',async()=>{
 const f=setup(),p=payload();
 await f.service.inspect(request(p));
 const altered=payload();altered.data.fields[0].value='DIFFERENT PRIVATE TEST VALUE';
 const x=await f.service.inspect(request(altered));safe(x);
 assert.equal(x.wouldAcknowledge,false);
 assert.equal(x.reason,'DEV_DURABLE_RECEIPT_NOT_VERIFIED');
 assert.equal(f.db.objects.size,2);
});
test('missing or misidentified ports and non-DEV configuration fail closed',()=>{
 const f=setup();
 const bad=[
  {},{mode:'SYNTHETIC_ONLY',signingSecret:SECRET,
   receiptPort:{kind:'GOOGLE_SHEETS'},replayPort:{}},
  {mode:'PRODUCTION',signingSecret:SECRET,receiptPort:f.receipt.port,
   replayPort:{kind:'DEV_SIGNED_TALLY_REPLAY_LEDGER',inspectAndRecord(){}}},
  {mode:'SYNTHETIC_ONLY',projectId:'production',signingSecret:SECRET,
   receiptPort:f.receipt.port,
   replayPort:{kind:'DEV_SIGNED_TALLY_REPLAY_LEDGER',inspectAndRecord(){}}}
 ];
 for(const args of bad)
  assert.throws(()=>make(args),/DEV_TALLY_DURABLE_PLAN_TRUSTED_PORTS_REQUIRED/);
});

test('contradictory storage write result can never be acknowledged',async()=>{
 const receipt=receiptPort(),db=database();
 receipt.port.createOnce=async()=>({status:'CREATED',writes:0});
 const ledger=createDevTallyReplayLedger({
  db:db.db,signingSecret:SECRET,ledgerSecret:LEDGER_KEY});
 const svc=make({mode:'SYNTHETIC_ONLY',signingSecret:SECRET,
  receiptPort:receipt.port,
  replayPort:{kind:'DEV_SIGNED_TALLY_REPLAY_LEDGER',
   inspectAndRecord:x=>ledger.inspectAndRecord(x)}});
 const r=await svc.inspect(request());safe(r);
 assert.equal(r.wouldAcknowledge,false);
 assert.equal(r.reason,'DEV_DURABLE_RECEIPT_NOT_RECORDED');
 assert.equal(db.getTransactions(),0);
});
