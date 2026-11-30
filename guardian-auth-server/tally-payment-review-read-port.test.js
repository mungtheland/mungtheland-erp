'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {DEV_SPREADSHEET_ID}=require('./tally-payment-link-preflight');
const {HEADERS}=require('./tally-payment-link-writer');
const {createDevPaymentReviewReadPort}=require('./tally-payment-review-read-port');
const token='a'.repeat(30);
test('read-only adapter uses exact allowlisted URL and GET',async()=>{
 let seen;
 const port=createDevPaymentReviewReadPort({spreadsheetId:DEV_SPREADSHEET_ID,getAccessToken:async()=>token,
 fetchImpl:async(url,options)=>{seen={url,options};return {ok:true,json:async()=>({values:[HEADERS,['xVG4R95','','','','','','NEEDS_REVIEW']]})};}});
 const snapshot=await port.readSnapshot();
 assert.equal(snapshot.rows[0][6],'NEEDS_REVIEW');
 assert.equal(seen.options.method,'GET');
 assert.match(seen.url,/1bnBBzAEOKxk_YnSKKMpCL5iBYLT9-I8Op51N8W37Z2k/);
 assert.equal(port.appendRow,undefined);
 assert.equal(port.updateRow,undefined);
});
test('production spreadsheet is rejected',()=>{
 assert.throws(()=>createDevPaymentReviewReadPort({spreadsheetId:'production',getAccessToken:async()=>token,fetchImpl:async()=>{}}),/NOT_CONFIGURED/);
});
test('schema mismatch blocks read',async()=>{
 const port=createDevPaymentReviewReadPort({spreadsheetId:DEV_SPREADSHEET_ID,getAccessToken:async()=>token,
 fetchImpl:async()=>({ok:true,json:async()=>({values:[['wrong']]})})});
 await assert.rejects(port.readSnapshot(),/SCHEMA_MISMATCH/);
});
test('missing authentication blocks before request',async()=>{
 let called=false;
 const port=createDevPaymentReviewReadPort({spreadsheetId:DEV_SPREADSHEET_ID,getAccessToken:async()=>'',fetchImpl:async()=>{called=true;}});
 await assert.rejects(port.readSnapshot(),/AUTH_UNAVAILABLE/);
 assert.equal(called,false);
});
