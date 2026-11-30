'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createDevIntakeLedgerReadPort}=require('./tally-payment-intake-ledger-read-port');
const {SHEET_ID,HEADERS}=require('./tally-payment-intake-ledger-reader');
const token='test-token-abcdefghijklmnopqrstuvwxyz';
test('reads bounded DEV ledger using GET and verifies exact headers',async()=>{
 let called=0;
 const port=createDevIntakeLedgerReadPort({spreadsheetId:SHEET_ID,
  getAccessToken:async()=>token,
  fetchImpl:async(url,options)=>{called++;
   assert.match(url,/spreadsheets\/1KJ3p5G7bGfUex6zMpmMKl5pShHBZ3Rh7p0nYWTHTiM8\/values/);
   assert.equal(options.method,'GET');
   assert.equal(options.headers.Authorization,'Bearer '+token);
   return {ok:true,json:async()=>({values:[HEADERS,['TEST:order:001','order:TEST-001','contract:TEST-001']]})};
  }});
 const snap=await port.readSnapshot();
 assert.equal(called,1);assert.equal(snap.rows.length,1);
 assert.equal(snap.rows[0][2],'contract:TEST-001');
 assert.equal(port.updateRow,undefined);
});
test('rejects a different spreadsheet ID',()=>{
 assert.throws(()=>createDevIntakeLedgerReadPort({spreadsheetId:'other',getAccessToken:async()=>token,fetchImpl:async()=>{}}));
});
test('rejects mismatched sheet schema',async()=>{
 const port=createDevIntakeLedgerReadPort({spreadsheetId:SHEET_ID,getAccessToken:async()=>token,
  fetchImpl:async()=>({ok:true,json:async()=>({values:[['wrong']]})})});
 await assert.rejects(port.readSnapshot(),/SCHEMA_MISMATCH/);
});
test('rejects failed remote reads',async()=>{
 const port=createDevIntakeLedgerReadPort({spreadsheetId:SHEET_ID,getAccessToken:async()=>token,
  fetchImpl:async()=>({ok:false})});
 await assert.rejects(port.readSnapshot(),/READ_FAILED/);
});
