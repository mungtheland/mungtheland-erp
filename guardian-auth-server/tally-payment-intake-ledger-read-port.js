'use strict';
// Authenticated read-only Google Sheets API port for the DEV intake ledger.
// No user-supplied sheet IDs or write methods.
const {SHEET_ID,SHEET_NAME,HEADERS}=require('./tally-payment-intake-ledger-reader');
const RANGE="'통합접수대장'!A1:R1000";
const API_ROOT='https://sheets.googleapis.com/v4/spreadsheets';
function createDevIntakeLedgerReadPort({spreadsheetId,getAccessToken,fetchImpl}={}){
 if(spreadsheetId!==SHEET_ID||typeof getAccessToken!=='function'||
  typeof fetchImpl!=='function')throw Error('DEV_LEDGER_READ_PORT_NOT_CONFIGURED');
 async function readSnapshot(){
  const token=await getAccessToken();
  if(typeof token!=='string'||token.length<20)throw Error('DEV_LEDGER_AUTH_UNAVAILABLE');
  const url=API_ROOT+'/'+SHEET_ID+'/values/'+encodeURIComponent(RANGE);
  const response=await fetchImpl(url,{method:'GET',headers:{Authorization:'Bearer '+token}});
  if(!response?.ok)throw Error('DEV_LEDGER_READ_FAILED');
  const payload=await response.json();
  const values=payload?.values;
  if(!Array.isArray(values)||!Array.isArray(values[0])||
   values[0].length!==HEADERS.length||
   HEADERS.some((h,i)=>values[0][i]!==h))
   throw Error('DEV_LEDGER_SCHEMA_MISMATCH');
  const rows=values.slice(1);
  if(rows.some(r=>!Array.isArray(r)||r.length>HEADERS.length))
   throw Error('DEV_LEDGER_ROWS_INVALID');
  return Object.freeze({spreadsheetId:SHEET_ID,sheetName:SHEET_NAME,
   headers:[...HEADERS],rows});
 }
 return Object.freeze({readSnapshot,spreadsheetId:SHEET_ID,sheetName:SHEET_NAME});
}
module.exports={createDevIntakeLedgerReadPort,RANGE};
