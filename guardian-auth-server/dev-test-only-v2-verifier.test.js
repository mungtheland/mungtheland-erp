'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {createV2Verifier:create}=require('./dev-test-only-v2-verifier');
const {createLedgerCore,digest,TTL_MS}=require('./dev-test-only-v2-ledger');
const {PATHS}=require('./dev-test-only-v2-preflight');
const {PROJECT,INTAKE_FORM_ID}=require('./dev-tally-test-only-pair-readonly');
const {PAYMENT_FORM_ID}=require('./dev-test-only-v2-source');
const T=Date.parse('2026-12-02T02:00:00Z'),TOKEN='A'.repeat(43),ID='synthetic-intake',PAY='synthetic-payment',AUTH='synthetic-auth';
function fixture({reserve=true,edit=()=>{},override={}}={}){
 const db=new DatabaseSync(':memory:');const ledger=createLedgerCore(db,{initialize:true});
 const questions=[{id:'hidden-parent',type:'HIDDEN_FIELDS',fields:[{uuid:'field-a',title:'testIntakeSubmissionId'},{uuid:'field-b',title:'testLinkToken'}]}];
 const catalog={questions},intake={page:1,hasMore:false,submissions:[{id:ID,formId:INTAKE_FORM_ID,isCompleted:true,submittedAt:new Date(T-1000).toISOString(),responses:[]}]};
 const payment={page:1,hasMore:false,questions:JSON.parse(JSON.stringify(questions)),submissions:[{
 id:PAY,formId:PAYMENT_FORM_ID,isCompleted:true,submittedAt:new Date(T+1000).toISOString(),responses:[
 {questionId:'hidden-parent',answer:{testIntakeSubmissionId:ID,testLinkToken:TOKEN}}]}]};
 if(reserve)ledger.reserve({tokenKey:digest('token',TOKEN),intakeKey:digest('intake',ID),
 schemaKey:digest('schema',['hidden-parent','field-a','field-b']),issuedAt:T,expiresAt:T+TTL_MS});
 edit({catalog,intake,payment});const calls=[];
 const service=create({mode:'DEV_TEST_ONLY_LOCAL',projectId:PROJECT,apiKey:'synthetic-api-key',
 allowedSubjectIds:['owner-a','owner-b'],authenticate:async t=>t===AUTH?{verified:true,status:'active',role:'co-owner',subjectId:'owner-a'}:null,
 ledger,now:()=>T+2000,get:async req=>{calls.push(req);return {statusCode:200,body:JSON.stringify([intake,catalog,payment][(calls.length-1)%3])};},...override});
 return {db,ledger,service,calls};
}
function safe(r){for(const k of ['legallyValidContractVerified','independentSettlementVerified','erpApproved','paymentEligible','passIssuable','deploymentAllowed','referenceTamperProof'])assert.equal(r[k],false);
 assert.equal(r.externalWrites,0);for(const x of [TOKEN,ID,PAY,AUTH,'synthetic-api-key','field-a','hidden-parent'])assert.equal(JSON.stringify(r).includes(x),false);}
async function run(options,fn){const f=fixture(options);try{await fn(f);}finally{f.db.close();}}
test('unreserved ledger denies before Tally requests and writes',()=>run({reserve:false},async f=>{
 const r=await f.service.verify({idToken:AUTH});safe(r);assert.equal(r.reason,'V2_LEDGER_NOT_RESERVED');assert.equal(f.calls.length,0);
}));
test('invalid auth denies before Tally requests',()=>run({},async f=>{
 const r=await f.service.verify({idToken:'bad'});safe(r);assert.equal(r.reason,'V2_CO_OWNER_REQUIRED');assert.equal(f.calls.length,0);assert.equal(f.ledger.inspect().consumed,false);
}));
test('exact REST source and reserved token consume once; replay blocked',()=>run({},async f=>{
 const r=await f.service.verify({idToken:AUTH});safe(r);assert.equal(r.reason,'V2_TOKEN_CONSUMED_TEST_ONLY');assert.equal(r.localTokenConsumed,true);
 assert.equal(r.referenceWasIssuedByServerVerified,true);assert.equal(r.referenceReplayProtected,false);
 assert.deepEqual(f.calls.map(x=>x.path),PATHS);assert.ok(f.calls.every(x=>x.method==='GET'&&x.hostname==='api.tally.so'));
 const replay=await f.service.verify({idToken:AUTH});safe(replay);assert.equal(replay.reason,'TOKEN_REPLAY_BLOCKED');assert.equal(replay.localTokenConsumed,false);assert.equal(replay.referenceReplayProtected,true);
}));
test('forged token and swapped reference fail without consumption',async()=>{
 for(const [field,value,reason] of [['testLinkToken','B'.repeat(43),'TOKEN_NOT_ISSUED'],['testIntakeSubmissionId','other','V2_INTAKE_REFERENCE_MISMATCH']])
 await run({edit:({payment})=>{payment.submissions[0].responses[0].answer[field]=value;}},async f=>{
 const r=await f.service.verify({idToken:AUTH});safe(r);assert.equal(r.reason,reason);assert.equal(f.ledger.inspect().consumed,false);});
});
test('empty, duplicate, incomplete, and additional submissions fail closed',async()=>{
 for(const edit of [p=>p.submissions=[],p=>p.submissions.push(p.submissions[0]),p=>p.submissions[0].isCompleted=false,p=>p.hasMore=true])
 await run({edit:({payment})=>edit(payment)},async f=>{const r=await f.service.verify({idToken:AUTH});safe(r);assert.equal(r.reason,'V2_PAYMENT_SOURCE_INVALID');assert.equal(f.ledger.inspect().consumed,false);});
});
test('matching but changed schema cannot consume reserved token',()=>run({edit:({catalog,payment})=>{
 catalog.questions[0].fields[1].uuid='changed';payment.questions[0].fields[1].uuid='changed';
}},async f=>{const r=await f.service.verify({idToken:AUTH});safe(r);assert.equal(r.reason,'TOKEN_BINDING_MISMATCH');assert.equal(f.ledger.inspect().consumed,false);}));
test('expired or future submission denied; transaction checks fresh clock',async()=>{
 await run({override:{now:()=>T+TTL_MS}},async f=>{const r=await f.service.verify({idToken:AUTH});safe(r);assert.equal(r.reason,'TOKEN_EXPIRED');assert.equal(f.ledger.inspect().consumed,false);});
 await run({edit:({payment})=>{payment.submissions[0].submittedAt=new Date(T+3000).toISOString();}},async f=>{const r=await f.service.verify({idToken:AUTH});safe(r);assert.equal(r.reason,'PAYMENT_TIME_INVALID');assert.equal(f.ledger.inspect().consumed,false);});
 let calls=0;await run({override:{now:()=>calls++===0?T+2000:T+TTL_MS}},async f=>{const r=await f.service.verify({idToken:AUTH});safe(r);assert.equal(r.reason,'TOKEN_EXPIRED');assert.equal(f.ledger.inspect().consumed,false);});
});
test('auth revoked after reads or transport failure never consumes',async()=>{
 let count=0;await run({override:{authenticate:async()=>++count===1?{verified:true,status:'active',role:'co-owner',subjectId:'owner-a'}:null}},async f=>{const r=await f.service.verify({idToken:AUTH});safe(r);assert.equal(r.reason,'V2_CO_OWNER_REQUIRED');assert.equal(f.ledger.inspect().consumed,false);});
 await run({override:{get:async()=>{throw Error(TOKEN);}}},async f=>{const r=await f.service.verify({idToken:AUTH});safe(r);assert.equal(r.reason,'V2_GET_UNAVAILABLE');assert.equal(f.ledger.inspect().consumed,false);});
});
test('unexpected local outcome is not treated as a success',()=>run({override:{ledger:{inspect:()=>({reserved:true}),consume:()=>{throw Error(TOKEN);}}}},async f=>{
 const r=await f.service.verify({idToken:AUTH});safe(r);assert.equal(r.reason,'V2_CONSUME_OUTCOME_UNKNOWN');assert.equal(r.localWriteConfirmed,null);assert.equal(r.localTokenConsumed,false);
}));
