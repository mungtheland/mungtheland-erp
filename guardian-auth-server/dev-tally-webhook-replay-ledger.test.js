'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createHmac}=require('node:crypto');
const {PROJECT,INTAKE_FORM_ID,EVENTS,SUBMISSIONS,createDevTallyReplayLedger:make}=
 require('./dev-tally-webhook-replay-ledger');
const SIGN='synthetic-signing-secret-not-for-live-webhooks';
const KEY='synthetic-independent-hmac-key-not-for-live-use';
const event=(e='TEST-EVENT-1',s='TEST-SUBMISSION-1')=>({
 eventId:e,eventType:'FORM_RESPONSE',createdAt:'2026-12-01T12:00:00.000Z',
 data:{formId:INTAKE_FORM_ID,responseId:s,submissionId:s,
  createdAt:'2026-12-01T11:59:59.000Z',
  fields:[{key:'TEST-PRIVATE',type:'INPUT_TEXT',value:'SYNTHETIC-PRIVATE-TEST-NAME'}]}
});
function signed(payload=event(),rawBody){
 const body=rawBody||Buffer.from(JSON.stringify(payload));
 const signature=createHmac('sha256',SIGN)
  .update(JSON.stringify(JSON.parse(body.toString('utf8')))).digest('base64');
 return {rawBody:body,headers:{'content-type':'application/json',
  'tally-signature':signature}};
}
function memoryDb({afterCommitError=false,beforeCommitError=false}={}){
 const documents=new Map(),creates=[];
 let queue=Promise.resolve();
 const db={
  projectId:PROJECT,
  collection:name=>({doc:id=>({path:name+'/'+id})}),
  runTransaction:async handler=>{
   // Simulate serialized Firestore transaction isolation even for 40 calls.
   const previous=queue;
   let done;
   queue=new Promise(resolve=>{done=resolve;});
   await previous;
   try{
    const pending=[];
    const tx={
     get:async ref=>{
      const value=documents.get(ref.path);
      return {exists:value!==undefined,data:()=>value};
     },
     create:(ref,data)=>{
      if(documents.has(ref.path)||pending.some(x=>x.path===ref.path))
       throw Error('ALREADY_EXISTS');
      pending.push({path:ref.path,data});
     }
    };
    const result=await handler(tx);
    if(beforeCommitError)throw Error('SECRET BEFORE COMMIT');
    // Atomic commit: none of the writes may already exist.
    for(const p of pending)if(documents.has(p.path))throw Error('CONFLICT');
    for(const p of pending){documents.set(p.path,p.data);creates.push(p.path);}
    if(afterCommitError)throw Error('SECRET AFTER COMMIT');
    return result;
   }finally{done();}
  }
 };
 return {db,documents,creates};
}
const service=f=>make({db:f.db,signingSecret:SIGN,ledgerSecret:KEY});
function safe(r){
 assert.equal(r.environment,'DEV');assert.equal(r.status,'NEEDS_REVIEW');
 for(const k of ['sourceRecordImmutable','submissionTermsCaptured',
  'archiveWriteAuthorized','contractSignedVerified','erpApproved',
  'paymentEligible','passIssuable'])assert.equal(r[k],false);
 const text=JSON.stringify(r);
 assert.equal(text.includes('SYNTHETIC-PRIVATE-TEST-NAME'),false);
 assert.equal(text.includes(SIGN),false);assert.equal(text.includes(KEY),false);
}
test('actual DEV intake internal ID is pinned separately from public slug',()=>{
 assert.equal(INTAKE_FORM_ID,'F1Q94W');
 assert.notEqual(INTAKE_FORM_ID,'OQGrdk');
 assert.equal(EVENTS,'dev_tally_webhook_events_v1');
 assert.equal(SUBMISSIONS,'dev_tally_webhook_submissions_v1');
});
test('valid signed synthetic delivery creates exactly two paired docs and no approval',async()=>{
 const f=memoryDb(),r=await service(f).inspectAndRecord(signed());safe(r);
 assert.equal(r.reason,'DEV_REPLAY_EVENT_RECORDED_ONLY');
 assert.equal(r.writes,2);assert.equal(r.replayProtectionSatisfied,true);
 assert.equal(f.documents.size,2);assert.equal(f.creates.length,2);
 for(const [name,data] of f.documents){
  assert.ok(name.startsWith(EVENTS+'/')||name.startsWith(SUBMISSIONS+'/'));
  assert.equal(name.includes('TEST-SUBMISSION'),false);
  assert.equal(data.sourceFormId,INTAKE_FORM_ID);
  assert.match(data.eventKey,/^[a-f0-9]{64}$/);
  assert.match(data.payloadKey,/^[a-f0-9]{64}$/);
  assert.equal(JSON.stringify(data).includes('PRIVATE'),false);
  assert.equal(JSON.stringify(data).includes('SYNTHETIC-PRIVATE'),false);
 }
});
test('exact signed delivery retried is idempotently ignored',async()=>{
 const f=memoryDb(),s=service(f),item=signed();
 const a=await s.inspectAndRecord(item),b=await s.inspectAndRecord(item);
 safe(a);safe(b);
 assert.equal(b.reason,'DEV_REPLAY_DUPLICATE_IGNORED');
 assert.equal(b.writes,0);assert.equal(b.replayDetected,true);
 assert.equal(f.documents.size,2);assert.equal(f.creates.length,2);
});
test('50 simultaneous deliveries cannot produce duplicate ledger records',async()=>{
 const f=memoryDb(),s=service(f),item=signed();
 const results=await Promise.all(Array.from({length:50},()=>s.inspectAndRecord(item)));
 for(const r of results)safe(r);
 assert.equal(results.filter(x=>x.reason==='DEV_REPLAY_EVENT_RECORDED_ONLY').length,1);
 assert.equal(results.filter(x=>x.reason==='DEV_REPLAY_DUPLICATE_IGNORED').length,49);
 assert.equal(f.documents.size,2);
});
test('same submission ID with another signed event is a conflict, not an extra record',async()=>{
 const f=memoryDb(),s=service(f);
 await s.inspectAndRecord(signed(event('EVENT-A','SUB-1')));
 const r=await s.inspectAndRecord(signed(event('EVENT-B','SUB-1')));safe(r);
 assert.equal(r.reason,'DEV_REPLAY_LEDGER_INCONSISTENT');
 assert.equal(r.writes,0);assert.equal(f.documents.size,2);
});
test('same event ID with a different submission is rejected',async()=>{
 const f=memoryDb(),s=service(f);
 await s.inspectAndRecord(signed(event('EVENT-A','SUB-1')));
 const r=await s.inspectAndRecord(signed(event('EVENT-A','SUB-2')));safe(r);
 assert.equal(r.reason,'DEV_REPLAY_LEDGER_INCONSISTENT');
 assert.equal(r.writes,0);assert.equal(f.documents.size,2);
});
test('a signed payload alteration under same event ID is detected as a conflict',async()=>{
 const f=memoryDb(),s=service(f);
 await s.inspectAndRecord(signed());
 const p=event();p.data.fields[0].value='CHANGED BUT SIGNED TEST DATA';
 const r=await s.inspectAndRecord(signed(p));safe(r);
 assert.equal(r.reason,'DEV_REPLAY_EVENT_CONFLICT');
 assert.equal(r.writes,0);
});
test('invalid, unsigned or tampered webhook payloads do not access Firestore',async()=>{
 const f=memoryDb(),s=service(f),payload=event();
 const a=signed(payload),mutated=event();mutated.data.fields[0].value='CHANGED';
 const examples=[
  {...a,headers:{'content-type':'application/json'}},
  {...a,rawBody:Buffer.from(JSON.stringify(mutated))},
  {...a,headers:{...a.headers,'tally-signature':'invalid'}},
  {rawBody:Buffer.alloc(0),headers:a.headers}
 ];
 for(const item of examples){
  const r=await s.inspectAndRecord(item);safe(r);
  assert.equal(r.reason,'DEV_REPLAY_SIGNED_SOURCE_UNVERIFIED');
 }
 assert.equal(f.creates.length,0);
});
test('operating form, share slug or other internal form cannot pass allowlist',async()=>{
 const f=memoryDb(),s=service(f);
 for(const id of ['PRzER1','OQGrdk','VpJWxM','OTHER-FORM']){
  const p=event();p.data.formId=id;
  const r=await s.inspectAndRecord(signed(p));safe(r);
  assert.equal(r.reason,'DEV_REPLAY_SIGNED_SOURCE_UNVERIFIED');
 }
 assert.equal(f.documents.size,0);
});
test('untrusted Firestore project and wrong keys fail at construction',()=>{
 const f=memoryDb();
 for(const x of [
  {db:{...f.db,projectId:'production'},signingSecret:SIGN,ledgerSecret:KEY},
  {db:f.db,signingSecret:SIGN,ledgerSecret:SIGN},
  {db:f.db,signingSecret:SIGN,ledgerSecret:'short'},
  {db:f.db,signingSecret:SIGN,ledgerSecret:KEY,projectId:'production'},
  {db:{projectId:PROJECT},signingSecret:SIGN,ledgerSecret:KEY}
 ])assert.throws(()=>make(x),/DEV_TALLY_REPLAY_LEDGER_NOT_CONFIGURED/);
});
test('ambiguous transaction result is not falsely reported as zero writes',async()=>{
 const f=memoryDb({afterCommitError:true}),s=service(f);
 const r=await s.inspectAndRecord(signed());safe(r);
 assert.equal(r.reason,'DEV_REPLAY_COMMIT_OUTCOME_UNKNOWN');
 assert.equal(r.writes,null);assert.equal(r.readOnly,false);
 assert.equal(f.documents.size,2);
 const next=await s.inspectAndRecord(signed());safe(next);
 assert.equal(next.reason,'DEV_REPLAY_COMMIT_OUTCOME_UNKNOWN');
 assert.equal(f.documents.size,2);
});
test('error before transaction commit writes nothing, returns unknown outcome',async()=>{
 const f=memoryDb({beforeCommitError:true}),r=await service(f).inspectAndRecord(signed());
 safe(r);assert.equal(r.reason,'DEV_REPLAY_COMMIT_OUTCOME_UNKNOWN');
 assert.equal(r.writes,null);assert.equal(f.documents.size,0);
});
test('JSON formatting differences do not falsely create a new event',async()=>{
 const f=memoryDb(),s=service(f),payload=event();
 const a=signed(payload);
 const b=signed(payload,Buffer.from(JSON.stringify(payload,null,2)));
 const first=await s.inspectAndRecord(a),second=await s.inspectAndRecord(b);
 safe(first);safe(second);
 assert.equal(second.reason,'DEV_REPLAY_DUPLICATE_IGNORED');
 assert.equal(f.documents.size,2);
});
test('missing Firestore snapshot state fails closed without identifiers in output',async()=>{
 const db={
  projectId:PROJECT,collection:name=>({doc:id=>({path:name+'/'+id})}),
  runTransaction:async fn=>fn({get:async()=>({exists:'false'}),
   create:()=>{throw Error('SHOULD NOT WRITE');}})
 };
 const r=await make({db,signingSecret:SIGN,ledgerSecret:KEY}).inspectAndRecord(signed());
 safe(r);assert.equal(r.reason,'DEV_REPLAY_COMMIT_OUTCOME_UNKNOWN');
 assert.equal(r.writes,null);
});
