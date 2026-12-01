'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createHash,createHmac}=require('node:crypto');
const {PROJECT,INTAKE_FORM_ID,createDevTallyReceiptRecoveryAudit:make}=
 require('./dev-tally-receipt-recovery-audit');
const {createDevTallyReplayLedger,EVENTS,SUBMISSIONS}=
 require('./dev-tally-webhook-replay-ledger');
const SECRET='synthetic-tally-signing-secret-not-live';
const KEY='independent-synthetic-ledger-hmac-secret-not-live';
const sha=b=>createHash('sha256').update(b).digest('hex');
const source=(eventId='TEST-EVENT-ONE',submissionId='TEST-SUBMISSION-ONE')=>({
 eventId,eventType:'FORM_RESPONSE',createdAt:'2026-12-01T09:01:00Z',
 data:{formId:INTAKE_FORM_ID,submissionId,responseId:submissionId,
  createdAt:'2026-12-01T09:00:00Z',
  fields:[{key:'synthetic',type:'INPUT_TEXT',
   value:'PRIVATE_SYNTHETIC_PERSON_DO_NOT_EXPOSE'}]}
});
function request(obj=source(),spaces=false){
 const rawBody=Buffer.from(JSON.stringify(obj,null,spaces?2:0),'utf8');
 const h=createHmac('sha256',SECRET).update(JSON.stringify(obj)).digest('base64');
 return {headers:{'content-type':'application/json','tally-signature':h},rawBody};
}
function mockDb({throwAudit=false,invalidSnapshot=false,unexpectedTx=false}={}){
 const records=new Map(),counters={readOnly:0,writes:0};
 const db={
  projectId:PROJECT,databaseId:'(default)',
  _settings:{ssl:true,servicePath:'firestore.googleapis.com',port:443},
  doc:path=>({path}),
  collection:collection=>({doc:id=>({path:collection+'/'+id})}),
  runTransaction:async(handler,options)=>{
   if(options?.readOnly===true)counters.readOnly++;
   else counters.writes++;
   if(options?.readOnly===true&&throwAudit)
    throw Error('SECRET_FIRESTORE_ACCESS_ERROR');
   if(options?.readOnly===true&&unexpectedTx)return 'SOME_UNEXPECTED_VALUE';
   const pending=[];
   const transaction={
    get:async ref=>{
     const data=records.get(ref.path);
     if(invalidSnapshot&&options?.readOnly===true)
      return {exists:'false',ref,path:ref.path,data:()=>data};
     return {exists:data!==undefined,ref,data:()=>data};
    },
    create:(ref,value)=>{
     if(options?.readOnly===true)throw Error('READ_ONLY_TRANSACTION_VIOLATION');
     if(records.has(ref.path))throw Error('ALREADY_EXISTS');
     pending.push([ref.path,value]);
    }
   };
   const output=await handler(transaction);
   for(const [key,value] of pending)records.set(key,value);
   return output;
  }
 };
 return {db,records,counters};
}
function mockReceipt({valid=false,down=false,alter=false,wrongType=false,
 invalidLength=false}={}){
 const calls=[];
 const port={
  kind:'DEV_CANONICAL_TALLY_DELIVERY_CREATE_ONCE',
  async verifyStored(ref){
   calls.push(ref);
   if(down)throw Error('SECRET_GCS_ACCESS_ERROR');
   if(!valid)return {status:'BLOCKED',reason:'DEV_TALLY_RECEIPT_READ_UNAVAILABLE'};
   return {
    status:'VERIFIED',environment:'DEV',
    receiptType:wrongType?'SIGNED_CONTRACT_PACKAGE':'SIGNED_TALLY_CANONICAL_EVENT',
    immutable:true,
    byteLength:invalidLength?ref.canonicalBytesLength+1:ref.canonicalBytesLength,
    sha256:alter?'0'.repeat(64):ref.expectedSha256
   };
  }
 };
 return {port,calls};
}
function setup({receipt={},db={}}={}){
 const cloud=mockDb(db),storage=mockReceipt(receipt);
 const ledger=createDevTallyReplayLedger({
  db:cloud.db,signingSecret:SECRET,ledgerSecret:KEY
 });
 const audit=make({db:cloud.db,receiptPort:storage.port,
  signingSecret:SECRET,ledgerSecret:KEY});
 return {...cloud,storage,ledger,audit};
}
function safe(r){
 assert.equal(r.status,'NEEDS_REVIEW');assert.equal(r.environment,'DEV');
 assert.equal(r.readOnly,true);assert.equal(r.writes,0);
 assert.equal(r.ackAllowed,false);assert.equal(r.automaticReplayAllowed,false);
 for(const field of ['sourceRecordImmutable','submissionTermsCaptured',
 'originalSignedContractArchived','contractSignedVerified','erpApproved',
 'paymentEligible','passIssuable'])assert.equal(r[field],false);
 const out=JSON.stringify(r);
 assert.equal(out.includes('PRIVATE_SYNTHETIC_PERSON'),false);
 assert.equal(out.includes(SECRET),false);
 assert.equal(out.includes(KEY),false);
 assert.equal(out.includes('TEST-SUBMISSION-ONE'),false);
}
test('new audit cannot be used as a webhook ACK or ERP approval path',async()=>{
 const f=setup({receipt:{valid:true}}),r=await f.audit.inspect(request());
 safe(r);assert.equal(r.receiptVerified,true);
 assert.equal(r.ledgerPairVerified,false);
 assert.equal(r.reason,'DEV_RECOVERY_RECEIPT_ONLY_REDELIVERY_REQUIRED');
 assert.equal(f.counters.readOnly,1);assert.equal(f.counters.writes,0);
});
test('matching synthetic receipt and replay pair is still read-only NEEDS_REVIEW',async()=>{
 const f=setup({receipt:{valid:true}}),msg=request();
 await f.ledger.inspectAndRecord(msg);
 const before=f.records.size;
 const r=await f.audit.inspect(msg);safe(r);
 assert.equal(r.reason,'DEV_RECOVERY_RECEIPT_AND_LEDGER_CONSISTENT_AUDIT_ONLY');
 assert.equal(r.sourceAuthenticated,true);
 assert.equal(r.receiptVerified,true);assert.equal(r.ledgerPairVerified,true);
 assert.equal(f.records.size,before);
 assert.equal(f.counters.readOnly,1);
});
test('when both GCS and Firestore are empty, fail closed without writes',async()=>{
 const f=setup(),r=await f.audit.inspect(request());safe(r);
 assert.equal(r.reason,'DEV_RECOVERY_BOTH_NOT_VERIFIED');
 assert.equal(r.receiptVerified,false);
 assert.equal(r.ledgerPairVerified,false);
 assert.equal(f.records.size,0);
});
test('ledger pair without verified GCS original requires manual recovery',async()=>{
 const f=setup(),msg=request();
 await f.ledger.inspectAndRecord(msg);
 const r=await f.audit.inspect(msg);safe(r);
 assert.equal(r.reason,'DEV_RECOVERY_LEDGER_WITHOUT_VERIFIED_RECEIPT');
 assert.equal(r.ledgerPairVerified,true);
 assert.equal(r.receiptVerified,false);
});
test('a one-sided Firestore event record is detected as partial history',async()=>{
 const f=setup({receipt:{valid:true}}),msg=request();
 await f.ledger.inspectAndRecord(msg);
 for(const key of [...f.records.keys()]){
  if(key.startsWith(SUBMISSIONS+'/'))f.records.delete(key);
 }
 const r=await f.audit.inspect(msg);safe(r);
 assert.equal(r.reason,'DEV_RECOVERY_PARTIAL_LEDGER_REQUIRES_REVIEW');
 assert.equal(r.receiptVerified,true);
 assert.equal(r.ledgerPairVerified,false);
});
test('partial ledger plus missing original remains blocked',async()=>{
 const f=setup(),msg=request();
 await f.ledger.inspectAndRecord(msg);
 for(const key of [...f.records.keys()]){
  if(key.startsWith(EVENTS+'/'))f.records.delete(key);
 }
 const r=await f.audit.inspect(msg);safe(r);
 assert.equal(r.reason,'DEV_RECOVERY_PARTIAL_LEDGER_AND_RECEIPT_UNVERIFIED');
});
test('tampered event and submission hashes are treated as ledger conflict',async()=>{
 const f=setup({receipt:{valid:true}}),msg=request();
 await f.ledger.inspectAndRecord(msg);
 const entry=[...f.records.keys()].find(key=>key.startsWith(EVENTS+'/'));
 f.records.set(entry,{...f.records.get(entry),payloadKey:'0'.repeat(64)});
 const r=await f.audit.inspect(msg);safe(r);
 assert.equal(r.reason,'DEV_RECOVERY_LEDGER_CONFLICT_REQUIRES_REVIEW');
});
test('foreign record types, source form and timestamps fail consistency',async()=>{
 for(const corruption of [
  {recordType:'SIGNED'},
  {sourceFormId:'PRzER1'},
  {environment:'PROD'},
  {sourceCreatedAt:'2026-12-03T00:00:00Z'},
  {recordVersion:3}
 ]){
  const f=setup({receipt:{valid:true}}),msg=request();
  await f.ledger.inspectAndRecord(msg);
  const entry=[...f.records.keys()].find(key=>key.startsWith(SUBMISSIONS+'/'));
  f.records.set(entry,{...f.records.get(entry),...corruption});
  const r=await f.audit.inspect(msg);safe(r);
  assert.equal(r.reason,'DEV_RECOVERY_LEDGER_CONFLICT_REQUIRES_REVIEW');
 }
});
test('a valid signature on modified answers cannot reuse earlier receipt+ledger',async()=>{
 const f=setup({receipt:{valid:true}}),msg=request();
 await f.ledger.inspectAndRecord(msg);
 const changed=source();changed.data.fields[0].value='CHANGED TEST ANSWER';
 const r=await f.audit.inspect(request(changed));safe(r);
 assert.equal(r.reason,'DEV_RECOVERY_LEDGER_CONFLICT_REQUIRES_REVIEW');
});
test('whitespace-only JSON differences do not change canonical audit hashes',async()=>{
 const f=setup({receipt:{valid:true}});
 await f.ledger.inspectAndRecord(request());
 const r=await f.audit.inspect(request(source(),true));safe(r);
 assert.equal(r.reason,'DEV_RECOVERY_RECEIPT_AND_LEDGER_CONSISTENT_AUDIT_ONLY');
});
test('untrusted Tally signing, missing signature or wrong form ID cause zero reads',async()=>{
 const f=setup({receipt:{valid:true}});
 const good=request();
 const badForm=source();badForm.data.formId='PRzER1';
 const examples=[
  {...good,headers:{'content-type':'application/json'}},
  {...good,headers:{...good.headers,'tally-signature':'broken'}},
  {...good,rawBody:Buffer.from(JSON.stringify(source('ALTERED-EVENT')))},
  request(badForm),
  request({...source(),data:{...source().data,formId:'OQGrdk'}})
 ];
 for(const input of examples){
  const r=await f.audit.inspect(input);safe(r);
  assert.equal(r.reason,'DEV_RECOVERY_SOURCE_NOT_AUTHENTICATED');
  assert.equal(r.sourceAuthenticated,false);
 }
 assert.equal(f.storage.calls.length,0);
 assert.equal(f.counters.readOnly,0);
});
test('GCS unavailable, wrong receipt type, wrong digest or size deny receipt verification',async()=>{
 for(const receipt of [
  {down:true},{valid:true,wrongType:true},{valid:true,alter:true},
  {valid:true,invalidLength:true}
 ]){
  const f=setup({receipt}),msg=request();
  await f.ledger.inspectAndRecord(msg);
  const r=await f.audit.inspect(msg);safe(r);
  assert.equal(r.reason,'DEV_RECOVERY_LEDGER_WITHOUT_VERIFIED_RECEIPT');
 }
});
test('Firestore outage or malformed snapshots never report consistent pair',async()=>{
 for(const db of [{throwAudit:true},{invalidSnapshot:true},{unexpectedTx:true}]){
  const f=setup({receipt:{valid:true},db}),msg=request();
  await f.ledger.inspectAndRecord(msg);
  const r=await f.audit.inspect(msg);safe(r);
  assert.equal(r.reason,'DEV_RECOVERY_LEDGER_READ_UNAVAILABLE');
  assert.equal(r.receiptVerified,true);
  assert.equal(r.ledgerPairVerified,false);
 }
});
test('wrong cloud project, database and insecure transport reject initialization',()=>{
 const f=setup();
 const config={db:f.db,receiptPort:f.storage.port,
  signingSecret:SECRET,ledgerSecret:KEY};
 for(const change of [
  {projectId:'production'},
  {db:{...f.db,projectId:'production'}},
  {db:{...f.db,databaseId:'other'}},
  {db:{...f.db,_settings:{ssl:false}}},
  {db:{...f.db,_settings:{servicePath:'localhost'}}},
  {ledgerSecret:SECRET},
  {ledgerSecret:'short'},
  {receiptPort:{kind:'GOOGLE_SHEETS',verifyStored:async()=>({})}}
 ]){
  assert.throws(()=>make({...config,...change}),
   /DEV_TALLY_RECOVERY_AUDIT_NOT_CONFIGURED/);
 }
});
test('50 concurrent read-only recovery checks do not change Firestore records',async()=>{
 const f=setup({receipt:{valid:true}}),msg=request();
 await f.ledger.inspectAndRecord(msg);
 const before=f.records.size;
 const results=await Promise.all(Array.from({length:50},()=>f.audit.inspect(msg)));
 assert.equal(f.records.size,before);assert.equal(f.counters.readOnly,50);
 for(const r of results){
  safe(r);
  assert.equal(r.reason,'DEV_RECOVERY_RECEIPT_AND_LEDGER_CONSISTENT_AUDIT_ONLY');
 }
});
test('even valid recovery diagnostic never returns IDs, webhook contents or archive URLs',async()=>{
 const f=setup({receipt:{valid:true}}),msg=request();
 await f.ledger.inspectAndRecord(msg);
 const r=await f.audit.inspect(msg);safe(r);
 for(const name of ['canonicalBytes','rawBody','eventId','submissionId',
  'eventKey','payloadKey','originalBytes','signatureUrl','signedUrl']){
  assert.equal(Object.hasOwn(r,name),false);
 }
});
