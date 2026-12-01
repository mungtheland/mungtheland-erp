'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {RANGE,createDevErpMappingReadiness}=require('./dev-erp-mapping-readiness');
const {DEV_SPREADSHEET_ID}=require('./tally-payment-link-preflight');
const {HEADERS}=require('./tally-payment-link-writer');
const id='2j2Z97L';
function row(status='NEEDS_REVIEW',applicationId='',contractId='',submission=id){
 return [submission,'',applicationId,contractId,'','',''+status,'',''];
}
function fixture(values=[HEADERS],opts={}){
 const requests=[];
 const sheets={spreadsheets:{values:{get:async args=>{
  requests.push(args);
  if(opts.fail)throw Error('INTERNAL_SECRET');
  return {data:{values}};
 }}}};
 return {reader:createDevErpMappingReadiness({sheets}),requests};
}
function blocked(r,reason){
 assert.equal(r.status,'BLOCKED');assert.equal(r.reason,reason);
 assert.equal(r.readOnly,true);assert.equal(r.erpApproved,false);
 assert.equal(r.signedContractVerified,false);assert.equal(r.paymentEligible,false);
 assert.equal(r.passIssuable,false);assert.equal(r.writes,0);
}
test('missing trusted ERP mapping row blocks without exposing applicant data',async()=>{
 const f=fixture([HEADERS,row('NEEDS_REVIEW','','','xVG4R95')]);
 const x=await f.reader.inspect(id);
 blocked(x,'DEV_ERP_MAPPING_ROW_ABSENT');
 assert.deepEqual(f.requests,[{spreadsheetId:DEV_SPREADSHEET_ID,range:RANGE}]);
 assert.equal(JSON.stringify(x).includes('xVG4R95'),false);
});
test('existing review row never becomes ERP approval',async()=>{
 const f=fixture([HEADERS,row()]);
 blocked(await f.reader.inspect(id),'DEV_ERP_MAPPING_REQUIRES_REVIEW');
});
test('even LINKED ERP and contract identifiers cannot confer approved or signed',async()=>{
 const f=fixture([HEADERS,row('LINKED','DEV-APP-001','DEV-CON-001')]);
 const x=await f.reader.inspect(id);
 blocked(x,'TRUSTED_ERP_APPROVAL_AND_CONTRACT_REQUIRED');
 assert.equal(JSON.stringify(x).includes('DEV-APP-001'),false);
});
test('LINKED with absent trusted identifiers is incomplete',async()=>{
 const f=fixture([HEADERS,row('LINKED','DEV-APP-001','')]);
 blocked(await f.reader.inspect(id),'DEV_ERP_MAPPING_INCOMPLETE');
});
test('duplicate payment submission rows fail closed',async()=>{
 const f=fixture([HEADERS,row(),row('LINKED','DEV-APP-001','DEV-CON-001')]);
 blocked(await f.reader.inspect(id),'DEV_ERP_MAPPING_DUPLICATE');
});
test('unexpected status blocks and does not treat free text as evidence',async()=>{
 const f=fixture([HEADERS,row('결제확인','DEV-APP-001','DEV-CON-001')]);
 blocked(await f.reader.inspect(id),'DEV_ERP_MAPPING_STATUS_UNVERIFIED');
});
test('wrong header, oversized row, and missing data block',async()=>{
 for(const values of [
  [['foo']],[[...HEADERS,'extra']],
  [HEADERS,[...row(),'extra']],null
 ]){
  const f=fixture(values);
  blocked(await f.reader.inspect(id),'DEV_ERP_MAPPING_SCHEMA_INVALID');
 }
});
test('read errors do not leak private errors',async()=>{
 const f=fixture([HEADERS],{fail:true});const x=await f.reader.inspect(id);
 blocked(x,'DEV_ERP_MAPPING_READ_UNAVAILABLE');
 assert.equal(JSON.stringify(x).includes('INTERNAL_SECRET'),false);
});
test('invalid ID never reads Google Sheets',async()=>{
 const f=fixture();
 for(const v of ['',null,'bad/id','x'.repeat(161)]){
  blocked(await f.reader.inspect(v),'DEV_PAYMENT_SUBMISSION_ID_INVALID');
 }
 assert.equal(f.requests.length,0);
});
test('production spreadsheet is rejected at construction',()=>{
 const fake={spreadsheets:{values:{get:async()=>({})}}};
 assert.throws(()=>createDevErpMappingReadiness({sheets:fake,spreadsheetId:'PROD_ID'}),
  /DEV_ERP_MAPPING_READER_NOT_CONFIGURED/);
});
