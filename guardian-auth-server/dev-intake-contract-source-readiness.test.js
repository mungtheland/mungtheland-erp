'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {SHEET_ID,RANGE,FIELDS,CONSENT_COLUMNS,createDevIntakeContractSourceReadiness}
 =require('./dev-intake-contract-source-readiness');
const ENTRY='o9JOLlM';
function header(){
 const h=Array(53).fill('SYNTH_TEST_HEADER');
 for(const [index,label] of Object.entries(FIELDS))h[Number(index)]=label;
 return h;
}
function intake(id=ENTRY){
 const row=Array(53).fill('');
 row[0]=id;row[3]='SYNTH_TEST_GUARDIAN';
 for(const i of CONSENT_COLUMNS)row[i]='TRUE';
 row[51]='https://example.invalid/contract/signature.png?secret=do-not-echo';
 row[52]='SYNTH_TEST_GUARDIAN';
 return row;
}
function fixture({rows=[header(),intake()],throws=false}={}){
 const calls=[];
 const sheets={spreadsheets:{values:{get:async options=>{
  calls.push(options);
  if(throws)throw Error('SECRET_INTERNAL_SPREADSHEET_ERROR');
  return {data:{values:rows}};
 }}}};
 return {calls,service:createDevIntakeContractSourceReadiness({sheets})};
}
function neverAuthorized(x){
 assert.equal(x.status,'NEEDS_REVIEW');
 assert.equal(x.contractSignedVerified,false);
 assert.equal(x.erpApproved,false);
 assert.equal(x.paymentEligible,false);
 assert.equal(x.passIssuable,false);
 assert.equal(x.writes,0);
 assert.equal(x.readOnly,true);
}
test('complete five checked consents and HTTPS signature are source only, never signed contract',async()=>{
 const f=fixture(),x=await f.service.inspect(ENTRY);
 neverAuthorized(x);
 assert.equal(x.reason,'DEV_CONTRACT_ORIGINAL_AND_VERSION_UNVERIFIED');
 assert.equal(x.requiredConsentSelectionsPresent,5);
 assert.equal(x.signatureReferenceHttps,true);
 assert.equal(x.signerMatchesGuardian,true);
 assert.equal(x.contractVersionVerified,false);
 assert.equal(x.signatureDigestVerified,false);
 assert.equal(x.originalSignaturePreservedVerified,false);
 assert.deepEqual(f.calls,[{spreadsheetId:SHEET_ID,range:RANGE}]);
 assert.equal(JSON.stringify(x).includes('SYNTH_TEST_GUARDIAN'),false);
 assert.equal(JSON.stringify(x).includes('do-not-echo'),false);
});
test('missing source row fails closed',async()=>{
 const f=fixture({rows:[header(),intake('OTHER-IN-01')]});
 const x=await f.service.inspect(ENTRY);
 neverAuthorized(x);assert.equal(x.reason,'DEV_CONTRACT_SOURCE_ROW_ABSENT');
});
test('duplicate intake row fails closed',async()=>{
 const f=fixture({rows:[header(),intake(),intake()]});
 const x=await f.service.inspect(ENTRY);
 neverAuthorized(x);assert.equal(x.reason,'DEV_CONTRACT_SOURCE_DUPLICATE');
});
test('a missing checkbox or non-TRUE checkbox is not treated as accepted',async()=>{
 for(const value of ['',false,'동의합니다','unchecked']){
  const row=intake();row[43]=value;
  const f=fixture({rows:[header(),row]});
  const x=await f.service.inspect(ENTRY);
  neverAuthorized(x);
  assert.equal(x.reason,'DEV_CONTRACT_CONSENT_SELECTIONS_MISSING');
  assert.equal(x.requiredConsentSelectionsPresent,4);
 }
});
test('non-HTTPS, malformed or absent signature reference blocks',async()=>{
 for(const url of ['', 'http://example.com/one.png','file:///tmp/a.png','data:image/png;base64,AAAA','not-a-url']){
  const row=intake();row[51]=url;
  const x=await fixture({rows:[header(),row]}).service.inspect(ENTRY);
  neverAuthorized(x);assert.equal(x.reason,'DEV_CONTRACT_SIGNATURE_REFERENCE_MISSING');
 }
});
test('signature with mismatching guardian signer blocks',async()=>{
 const row=intake();row[52]='ANOTHER_GUARDIAN';
 const x=await fixture({rows:[header(),row]}).service.inspect(ENTRY);
 neverAuthorized(x);assert.equal(x.reason,'DEV_CONTRACT_SIGNER_MISMATCH');
});
test('critical schema drift, extra fields or invalid reads fail closed',async()=>{
 const cases=[ [['wrong']],[[...header(),'unexpected']], [header(),[...intake(),'unexpected']],null ];
 for(const rows of cases){
  const x=await fixture({rows}).service.inspect(ENTRY);
  neverAuthorized(x);
  assert.equal(x.reason,'DEV_CONTRACT_SOURCE_SCHEMA_INVALID');
 }
 const drift=header();drift[51]='Different signature column';
 const x=await fixture({rows:[drift,intake()]}).service.inspect(ENTRY);
 neverAuthorized(x);assert.equal(x.reason,'DEV_CONTRACT_SOURCE_SCHEMA_INVALID');
});
test('backend read outage returns generic error and does not leak source details',async()=>{
 const x=await fixture({throws:true}).service.inspect(ENTRY);
 neverAuthorized(x);assert.equal(x.reason,'DEV_CONTRACT_SOURCE_READ_UNAVAILABLE');
 assert.equal(JSON.stringify(x).includes('SECRET'),false);
});
test('invalid intake ID does not cause a Sheets request',async()=>{
 const f=fixture();
 for(const input of [null,undefined,'','a/b','x'.repeat(161)]){
  const x=await f.service.inspect(input);
  neverAuthorized(x);assert.equal(x.reason,'DEV_INTAKE_SUBMISSION_ID_INVALID');
 }
 assert.equal(f.calls.length,0);
});
test('rejects configuration for a production spreadsheet',()=>{
 const fake={spreadsheets:{values:{get:()=>({})}}};
 assert.throws(()=>createDevIntakeContractSourceReadiness({
  sheets:fake,spreadsheetId:'PROD_SHEET_ID'
 }),/DEV_CONTRACT_SOURCE_READER_NOT_CONFIGURED/);
});
