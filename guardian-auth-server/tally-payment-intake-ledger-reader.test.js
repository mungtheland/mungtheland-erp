'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {inspectDevIntakeLedger,SHEET_ID,SHEET_NAME,HEADERS}=require('./tally-payment-intake-ledger-reader');
const inspect=(rows,paymentSubmissionId='xVG4R95')=>inspectDevIntakeLedger({
 spreadsheetId:SHEET_ID,sheetName:SHEET_NAME,headers:[...HEADERS],rows,paymentSubmissionId
});
test('actual payment submission is not present in observed ledger references',()=>{
 const rows=[['TEST:order:001','order:TEST-001','contract:TEST-001'],
  ['order:ArE8rly','order:ArE8rly',null],
  ['contract:GeZddjp',null,'contract:GeZddjp']];
 const r=inspect(rows);assert.equal(r.reason,'NO_EXACT_LEDGER_REFERENCE');
 assert.equal(r.paymentEligible,false);assert.equal(r.writes,0);
});
test('even exact order/contract refs cannot prove ERP approval',()=>{
 const r=inspect([['xVG4R95','xVG4R95','contract:TEST-001']]);
 assert.equal(r.reason,'TRUSTED_ERP_APPROVAL_AND_MAPPING_REQUIRED');
 assert.equal(r.paymentEligible,false);
});
test('incomplete contract reference remains blocked',()=>{
 assert.equal(inspect([['xVG4R95','xVG4R95',null]]).reason,'ORDER_OR_CONTRACT_REFERENCE_MISSING');
});
test('duplicate exact matches are blocked',()=>{
 const r=['xVG4R95','xVG4R95','contract:TEST-001'];
 assert.equal(inspect([r,r]).reason,'DUPLICATE_LEDGER_CANDIDATES');
});
test('wrong spreadsheet or changed headers are blocked',()=>{
 assert.equal(inspectDevIntakeLedger({spreadsheetId:'other',sheetName:SHEET_NAME,headers:HEADERS,rows:[],paymentSubmissionId:'xVG4R95'}).reason,'LEDGER_SCHEMA_UNVERIFIED');
});
