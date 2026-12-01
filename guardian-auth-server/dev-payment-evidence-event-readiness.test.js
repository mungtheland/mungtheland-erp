'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {
 HEADERS,RANGE,createDevPaymentEvidenceEventReadiness
}=require('./dev-payment-evidence-event-readiness');
const SHEET_ID='1bnBBzAEOKxk_YnSKKMpCL5iBYLT9-I8Op51N8W37Z2k';
const id='2j2Z97L';
function event(overrides={}){
 const e=Array(HEADERS.length).fill('');
 Object.assign(e,{0:'SYNTH-EVENT-001',1:'SYNTH-REQUEST-001',4:'DEV',
  5:'VpJWxM',6:id,7:'SYNTH-APP-001'});
 for(const [col,v] of Object.entries(overrides))e[Number(col)]=v;
 return e;
}
function fixture({values=[HEADERS],throws=false}={}){
 const calls=[];const sheets={spreadsheets:{values:{get:async args=>{
  calls.push(args);
  if(throws)throw Error('SECRET_GOOGLE_ERROR');
  return {data:{values}};
 }}}};
 return {calls,port:createDevPaymentEvidenceEventReadiness({sheets})};
}
test('empty DEV evidence event ledger is blocked without implying payment approval',async()=>{
 const f=fixture();const r=await f.port.inspect(id);
 assert.equal(r.status,'BLOCKED');
 assert.equal(r.reason,'DEV_SETTLEMENT_EVIDENCE_ABSENT');
 assert.equal(r.verifiedSettlement,false);assert.equal(r.paymentEligible,false);
 assert.equal(r.passIssuable,false);assert.equal(r.writes,0);assert.equal(r.readOnly,true);
 assert.deepEqual(f.calls,[{spreadsheetId:SHEET_ID,range:RANGE}]);
});
test('event matching DEV submission still requires external verified payment proof',async()=>{
 const f=fixture({values:[HEADERS,event()]});
 const r=await f.port.inspect(id);
 assert.equal(r.reason,'DEV_SETTLEMENT_EVENT_INDEPENDENT_PROOF_REQUIRED');
 assert.equal(r.verifiedSettlement,false);assert.equal(r.paymentEligible,false);
 assert.equal(JSON.stringify(r).includes('SYNTH-REQUEST-001'),false);
});
test('no mapping by dog name, phone, application ID or different submission ID',async()=>{
 const f=fixture({values:[HEADERS,event({6:'OTHER-PAYMENT-ID'})]});
 assert.equal((await f.port.inspect(id)).reason,'DEV_SETTLEMENT_EVIDENCE_ABSENT');
});
test('production or wrong form cannot become verified evidence',async()=>{
 for(const e of [event({4:'PROD'}),event({5:'PRzER1'}),event({7:''}),event({0:''})]){
  const f=fixture({values:[HEADERS,e]});
  assert.equal((await f.port.inspect(id)).reason,'DEV_SETTLEMENT_EVENT_PROVENANCE_UNVERIFIED');
 }
});
test('duplicate event rows require reconciliation even if they share a submission ID',async()=>{
 const f=fixture({values:[HEADERS,event(),event({0:'SYNTH-EVENT-002'})]});
 assert.equal((await f.port.inspect(id)).reason,'DEV_SETTLEMENT_EVENTS_RECONCILIATION_REQUIRED');
});
test('unexpected headers and oversized rows block',async()=>{
 for(const rows of [
  [['wrong']],
  [[...HEADERS.slice(0,-1)]],
  [HEADERS,[...event(), 'overflow']],
  null
 ]){
  const f=fixture({values:rows});
  assert.equal((await f.port.inspect(id)).reason,'DEV_SETTLEMENT_LEDGER_SCHEMA_INVALID');
 }
});
test('source read failure is generic and does not leak credentials',async()=>{
 const f=fixture({throws:true}),r=await f.port.inspect(id);
 assert.equal(r.reason,'DEV_SETTLEMENT_LEDGER_READ_UNAVAILABLE');
 assert.equal(JSON.stringify(r).includes('SECRET_'),false);
});
test('invalid submission identifier never triggers an external read',async()=>{
 const f=fixture();
 for(const x of ['',null,{},'a/b','x'.repeat(161)]){
  assert.equal((await f.port.inspect(x)).reason,'DEV_PAYMENT_SUBMISSION_ID_INVALID');
 }
 assert.equal(f.calls.length,0);
});
test('production spreadsheet cannot be configured',()=>{
 assert.throws(()=>createDevPaymentEvidenceEventReadiness({spreadsheetId:'PROD-ID',sheets:{spreadsheets:{values:{get(){}}}}}),/DEV_SETTLEMENT_READ_PORT_NOT_CONFIGURED/);
});
