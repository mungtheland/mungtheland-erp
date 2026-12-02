'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {createLedgerCore,digest,TTL_MS}=require('./dev-test-only-v2-ledger');
const {createV2Issuer}=require('./dev-test-only-v2-issuer');
const {PROJECT,INTAKE_FORM_ID}=require('./dev-tally-test-only-pair-readonly');
const {PAYMENT_FORM_ID}=require('./dev-test-only-v2-source');
const START=Date.parse('2026-12-02T02:00:00Z');
const key=x=>digest('synthetic',x);
const record=()=>({tokenKey:key('token'),intakeKey:key('intake'),schemaKey:key('schema'),
 issuedAt:START,expiresAt:START+TTL_MS});
function dbFixture(fn){return async()=>{const db=new DatabaseSync(':memory:');try{await fn(createLedgerCore(db,{initialize:true}),db);}finally{db.close();}};}
const consume=(ledger,overrides={})=>ledger.consume({...record(),paymentKey:key('payment'),submittedAt:START,now:START,...overrides});
test('single slot refuses any second issuance even after use',dbFixture(ledger=>{
 assert.equal(ledger.reserve(record()),'RESERVED');assert.equal(ledger.reserve({...record(),tokenKey:key('other')}),'ALREADY_RESERVED');
 assert.equal(consume(ledger),'CONSUMED');assert.equal(ledger.reserve(record()),'ALREADY_RESERVED');
 assert.equal(ledger.inspect().consumed,true);
}));
test('wrong token, intake, schema and expired time cannot consume',dbFixture(ledger=>{
 ledger.reserve(record());
 assert.equal(consume(ledger,{tokenKey:key('other')}),'TOKEN_NOT_ISSUED');
 assert.equal(consume(ledger,{intakeKey:key('other')}),'TOKEN_BINDING_MISMATCH');
 assert.equal(consume(ledger,{schemaKey:key('other')}),'TOKEN_BINDING_MISMATCH');
 assert.equal(consume(ledger,{now:START+TTL_MS}),'TOKEN_EXPIRED');
 assert.equal(consume(ledger,{submittedAt:START-1}),'PAYMENT_TIME_INVALID');
 assert.equal(ledger.inspect().consumed,false);
 assert.equal(consume(ledger),'CONSUMED');
}));
test('reopen SQL core retains reservation and usage',dbFixture((ledger,db)=>{
 ledger.reserve(record());assert.equal(consume(ledger),'CONSUMED');
 const reopened=createLedgerCore(db);assert.equal(consume(reopened),'TOKEN_REPLAY_BLOCKED');
}));
test('bad schema version and invalid records fail closed',dbFixture((ledger,db)=>{
 assert.throws(()=>ledger.reserve({...record(),expiresAt:START}));
 db.exec('PRAGMA user_version=99');assert.throws(()=>createLedgerCore(db));
}));
function issuerFixture(ledger,extra={}){
 const catalog={questions:[{id:'synthetic-parent',type:'HIDDEN_FIELDS',formId:PAYMENT_FORM_ID,
 fields:[{uuid:'field-a',title:'testIntakeSubmissionId'},{uuid:'field-b',title:'testLinkToken'}]}]};
 const intake={page:1,hasMore:false,submissions:[{id:'synthetic-intake',formId:INTAKE_FORM_ID,
 isCompleted:true,submittedAt:'2026-12-02T01:00:00Z',responses:[]}]};
 const payment={page:1,hasMore:false,submissions:[]};
 let calls=0;
 return {service:createV2Issuer({mode:'DEV_TEST_ONLY_LOCAL',projectId:PROJECT,
 apiKey:'synthetic-api-key',allowedSubjectIds:['owner-a','owner-b'],now:()=>START,
 authenticate:async t=>t==='valid'?{verified:true,status:'active',role:'co-owner',subjectId:'owner-a'}:null,
 get:async()=>({statusCode:200,body:JSON.stringify([intake,catalog,payment][calls++%3])}),ledger,...extra}),
 calls:()=>calls};
}
test('issuer binds exact V2 URL and does not expose values in public report',dbFixture(async ledger=>{
 const f=issuerFixture(ledger),r=await f.service.issue({idToken:'valid'});
 assert.equal(r.report.tokenIssued,true);assert.equal(r.report.paymentEligible,false);
 assert.equal(r.report.deploymentAllowed,false);assert.equal(r.report.referenceWasIssuedByServerVerified,false);
 const url=new URL(r.privateLaunchUrl);assert.equal(url.origin,'https://tally.so');
 assert.equal(url.pathname,'/r/OQ5zYk');assert.equal(url.searchParams.get('testIntakeSubmissionId'),'synthetic-intake');
 assert.equal(url.searchParams.get('testLinkToken').length,43);
 assert.equal(JSON.stringify(r.report).includes(url.searchParams.get('testLinkToken')),false);
 assert.equal(JSON.stringify(r.report).includes('synthetic-intake'),false);
 assert.equal((await f.service.issue({idToken:'valid'})).report.reason,'V2_ALREADY_RESERVED');
}));
test('denied authentication means no Tally reads or local reservation',dbFixture(async ledger=>{
 const f=issuerFixture(ledger),r=await f.service.issue({idToken:'invalid'});
 assert.equal(r.report.tokenIssued,false);assert.equal(f.calls(),0);assert.equal(ledger.inspect().reserved,false);
}));
test('preflight failure denies reservation',dbFixture(async ledger=>{
 const f=issuerFixture(ledger,{get:async()=>({statusCode:403,body:''})});
 const r=await f.service.issue({idToken:'valid'});assert.equal(r.report.tokenIssued,false);
 assert.equal(ledger.inspect().reserved,false);
}));
test('uncertain local commit never releases launch URL',async()=>{
 const f=issuerFixture({reserve(){throw Error('private');}});
 const r=await f.service.issue({idToken:'valid'});
 assert.equal(r.report.localWriteConfirmed,null);assert.equal(r.report.tokenIssued,false);
 assert.equal('privateLaunchUrl' in r,false);
});
