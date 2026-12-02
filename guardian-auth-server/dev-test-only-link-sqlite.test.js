'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const exec=promisify(execFile);
const {createSyntheticSqliteLedger:open,PREFIX,FILE}=require('./dev-test-only-link-sqlite');
const {createSyntheticLinkSecurity:create,TTL_MS}=require('./dev-test-only-link-security');
const {INTAKE_FORM_ID,PAYMENT_FORM_ID}=require('./dev-tally-test-only-pair-readonly');
const START=1796184000000;
const key=n=>n.toString(16).padStart(64,'0');
const record=n=>({intakeKey:key(n),intakeFormId:INTAKE_FORM_ID,paymentFormId:PAYMENT_FORM_ID,
 issuedAt:START,expiresAt:START+TTL_MS});
const validate=r=>!r?'TOKEN_NOT_ISSUED':r.used?'TOKEN_REPLAY_BLOCKED':null;
async function fixture(fn){
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),PREFIX));
 const handles=[];
 const connect=(createNew=false)=>{
  const ledger=open({mode:'SYNTHETIC_ONLY',directory,createNew});
  handles.push(ledger);return ledger;
 };
 try{await fn({directory,connect});}
 finally{for(const x of handles)x.close();fs.rmSync(directory,{recursive:true,force:true});}
}
function service(ledger){
 const records=new Map();
 const security=create({mode:'SYNTHETIC_ONLY',ledger,
  authenticate:async t=>t==='owner'?{verified:true,status:'active',role:'co-owner',subjectId:'owner-a'}:null,
  allowedSubjectIds:['owner-a','owner-b'],now:()=>START,
  readIntake:async id=>({environment:'DEV_TEST_ONLY',formId:INTAKE_FORM_ID,submissionId:id,
   isCompleted:true,submittedAtMs:START-1}),
  readPayment:async id=>records.get(id)});
 return {issue:id=>security.issue({idToken:'owner',intakeSubmissionId:id}),
  pay:id=>security.consume({idToken:'owner',paymentSubmissionId:id}),
  put:(token,id='synthetic-payment',intake='synthetic-intake')=>records.set(id,{
   environment:'DEV_TEST_ONLY',formId:PAYMENT_FORM_ID,submissionId:id,isCompleted:true,
   submittedAtMs:START,intakeSubmissionId:intake,linkToken:token})};
}
function safe(r){
 for(const k of ['durableReplayProtectionVerified','referenceWasIssuedByServerVerified',
 'referenceTamperProof','referenceReplayProtected','authenticatedCoOwnerVerified',
 'legallyValidContractVerified','independentSettlementVerified','erpApproved',
 'paymentEligible','passIssuable','deploymentAllowed'])assert.equal(r[k],false);
 assert.equal(r.externalWrites,0);assert.equal(r.newSpendKrw,0);
}
test('actual service can consume issued token after database close and reopen',()=>fixture(async({connect})=>{
 const a=connect(true),s=service(a),i=await s.issue('synthetic-intake');safe(i);
 assert.equal(i.simulatedIssue,true);a.close();
 const b=connect(),t=service(b);t.put(i.token);const r=await t.pay('synthetic-payment');safe(r);
 assert.equal(r.simulatedConsumption,true);b.close();
 const c=connect(),u=service(c);u.put(i.token);
 assert.equal((await u.pay('synthetic-payment')).reason,'TOKEN_REPLAY_BLOCKED');
 assert.equal((await u.issue('synthetic-intake')).reason,'INTAKE_ALREADY_RESERVED');
}));
test('token and intake uniqueness survive reopen',()=>fixture(({connect})=>{
 const a=connect(true);assert.equal(a.reserve(key(1),record(2)),'RESERVED');a.close();
 const b=connect();assert.equal(b.reserve(key(3),record(2)),'INTAKE_ALREADY_RESERVED');
 assert.equal(b.reserve(key(1),record(4)),'TOKEN_COLLISION');
}));
test('payment uniqueness is durable across different tokens',()=>fixture(({connect})=>{
 const a=connect(true);a.reserve(key(1),record(2));a.reserve(key(3),record(4));
 assert.equal(a.consume(key(1),key(5),validate),'CONSUMED');a.close();
 const b=connect();assert.equal(b.consume(key(3),key(5),validate),'PAYMENT_REPLAY_BLOCKED');
 assert.equal(b.consume(key(3),key(6),validate),'CONSUMED');
}));
test('validation refusal and thrown exception roll back before use',()=>fixture(({connect})=>{
 const a=connect(true);a.reserve(key(1),record(2));
 assert.equal(a.consume(key(1),key(5),()=> 'TOKEN_BINDING_MISMATCH'),'TOKEN_BINDING_MISMATCH');
 assert.throws(()=>a.consume(key(1),key(5),()=>{throw Error('synthetic failure');}));
 assert.throws(()=>a.consume(key(1),key(5),()=>Promise.resolve(null)));
 assert.equal(a.consume(key(1),key(5),validate),'CONSUMED');
}));
test('two independent child processes race to consume one token',()=>fixture(async({connect,directory})=>{
 const a=connect(true);a.reserve(key(1),record(2));a.close();
 const worker="const {createSyntheticSqliteLedger:open}=require('./dev-test-only-link-sqlite');"+
  "const a=open({mode:'SYNTHETIC_ONLY',directory:process.argv[1]});"+
  "try{process.stdout.write(a.consume(process.argv[2],process.argv[3],r=>!r?'TOKEN_NOT_ISSUED':r.used?'TOKEN_REPLAY_BLOCKED':null));}finally{a.close();}";
 const run=n=>exec(process.execPath,['-e',worker,directory,key(1),key(n)],{cwd:__dirname,timeout:15000,maxBuffer:4096});
 const results=(await Promise.all([run(5),run(6)])).map(x=>x.stdout).sort();
 assert.deepEqual(results,['CONSUMED','TOKEN_REPLAY_BLOCKED']);
}));
test('two independent child processes race to claim same payment with different tokens',()=>fixture(async({connect,directory})=>{
 const a=connect(true);a.reserve(key(1),record(2));a.reserve(key(3),record(4));a.close();
 const worker="const {createSyntheticSqliteLedger:open}=require('./dev-test-only-link-sqlite');"+
  "const a=open({mode:'SYNTHETIC_ONLY',directory:process.argv[1]});"+
  "try{process.stdout.write(a.consume(process.argv[2],process.argv[3],r=>!r?'TOKEN_NOT_ISSUED':r.used?'TOKEN_REPLAY_BLOCKED':null));}finally{a.close();}";
 const run=n=>exec(process.execPath,['-e',worker,directory,key(n),key(5)],{cwd:__dirname,timeout:15000,maxBuffer:4096});
 const results=(await Promise.all([run(1),run(3)])).map(x=>x.stdout).sort();
 assert.deepEqual(results,['CONSUMED','PAYMENT_REPLAY_BLOCKED']);
}));
test('missing database is not silently recreated and existing file cannot be initialized again',()=>fixture(({connect,directory})=>{
 assert.throws(()=>connect());
 assert.equal(fs.existsSync(path.join(directory,FILE)),false);
 const a=connect(true);a.close();assert.throws(()=>connect(true));
 const b=connect();b.close();
}));
test('corrupted schema fails closed on reopen',()=>fixture(({connect,directory})=>{
 const a=connect(true);a.close();
 const {DatabaseSync}=require('node:sqlite');
 const db=new DatabaseSync(path.join(directory,FILE));
 try{db.exec('PRAGMA user_version=99');}finally{db.close();}
 assert.throws(()=>connect());
}));
test('raw synthetic bearer and IDs do not appear in persisted database',()=>fixture(async({connect,directory})=>{
 const a=connect(true),s=service(a),i=await s.issue('synthetic-intake');
 s.put(i.token);assert.equal((await s.pay('synthetic-payment')).simulatedConsumption,true);a.close();
 const bytes=fs.readFileSync(path.join(directory,FILE));
 for(const value of [i.token,'synthetic-intake','synthetic-payment'])
  assert.equal(bytes.includes(Buffer.from(value)),false);
}));
test('foreign scope and non-test mode are rejected before opening database',()=>{
 assert.throws(()=>open({mode:'DEV',directory:os.tmpdir()}));
 assert.throws(()=>open({mode:'SYNTHETIC_ONLY',directory:os.tmpdir(),createNew:true}));
});
test('closed ledger denies service operations without unlocking gates',()=>fixture(async({connect})=>{
 const a=connect(true),s=service(a),i=await s.issue('synthetic-intake');a.close();
 s.put(i.token);const r=await s.pay('synthetic-payment');safe(r);
 assert.equal(r.reason,'SYNTHETIC_CONSUME_UNAVAILABLE');
 assert.equal(r.simulatedConsumption,false);
}));
