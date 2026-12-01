'use strict';
// Compare DEV Sheets column A clipboard IDs with Tally REST submissions,
// in memory on the local PC only. Clipboard source is user-supplied and
// NOT independent authentication of the Google Sheet's row provenance.
// No names, submission IDs, tokens, answers, URL, hashes or raw input logged.
const {API_PATH,API_VERSION,FORM_ID,EXPECTED_TEST_ROWS}=
 require('./dev-tally-rest-submission-ids-readonly');
const PROJECT='mungtheland-guardian-test';
const ID=/^[A-Za-z0-9._:-]{4,160}$/;
function report(reason,more={}){
 return Object.freeze({
  status:'NEEDS_REVIEW',reason,environment:'DEV',sourceFormId:FORM_ID,
  expectedSheetId:'1E0HjSRuAkiX1MNJBCllhewOH1kJ8pxHRHbVpccBFHnk',
  readOnly:true,writes:0,initialNewSpendBudgetKrw:0,
  sheetSourceAuthenticated:false,
  submittedIdSetsEqual:false,apiSubmissionIdsValidated:false,
  webhookHmacVerified:false,originalSignedContractArchived:false,
  submissionTimeTermsVerified:false,contractSignedVerified:false,
  erpApproved:false,paymentEligible:false,passIssuable:false,
  deploymentAllowed:false,...more
 });
}
function readClipboardIds(text){
 if(typeof text!=='string'||text.length>8192)return null;
 // Exact Google Sheets single-column copy only. Reject multi-column
 // TSV, quoted CSV, headers, HTML, URLs, tabs, or multiline extras.
 const lines=text.replace(/^\uFEFF/,'').replace(/\r\n/g,'\n')
  .replace(/\r/g,'\n').replace(/\n+$/,'').split('\n');
 if(lines.length!==EXPECTED_TEST_ROWS||
    lines.some(v=>!ID.test(v))||
    new Set(lines).size!==EXPECTED_TEST_ROWS)return null;
 return Object.freeze(lines);
}
function compareRestAndClipboard(rest,clipboardText){
 const sheet=readClipboardIds(clipboardText);
 if(!sheet)return report('DEV_CLIPBOARD_EXPECTED_12_IDS_INVALID');
 if(!rest||typeof rest!=='object'||Array.isArray(rest)||
    rest.page!==1||rest.hasMore!==false||
    !Array.isArray(rest.submissions)||
    rest.submissions.length!==EXPECTED_TEST_ROWS)
  return report('DEV_REST_PAGE_OR_COUNT_INVALID');
 const restIds=new Set();
 for(const record of rest.submissions){
  if(!record||typeof record!=='object'||Array.isArray(record)||
     record.formId!==FORM_ID||record.isCompleted!==true||
     typeof record.id!=='string'||!ID.test(record.id)||
     restIds.has(record.id)||typeof record.submittedAt!=='string')
   return report('DEV_REST_IDS_INVALID');
  const t=Date.parse(record.submittedAt);
  if(!Number.isFinite(t)||
     t<Date.parse('2026-11-28T15:00:00Z')||
     t>=Date.parse('2026-11-29T15:00:00Z'))
   return report('DEV_REST_SUBMISSION_DAY_INVALID');
  restIds.add(record.id);
 }
 const matched=sheet.filter(id=>restIds.has(id)).length;
 const missing=EXPECTED_TEST_ROWS-matched;
 const total={
  clipboardIdCount:sheet.length,restIdCount:restIds.size,
  matchedIdCount:matched,missingFromTallyCount:missing,
  missingFromClipboardCount:restIds.size-matched
 };
 if(matched!==EXPECTED_TEST_ROWS)
  return report('DEV_SHEET_REST_ID_SET_MISMATCH',total);
 return report('DEV_SHEET_REST_ID_SETS_MATCH_UNAUTHENTICATED_SHEET_COPY',{
  ...total,submittedIdSetsEqual:true,apiSubmissionIdsValidated:true
 });
}
async function compareWithApi({get,apiKey,clipboardText,projectId=PROJECT}={}){
 if(projectId!==PROJECT||FORM_ID!=='OQGrdk'||
    typeof get!=='function'||typeof apiKey!=='string'||
    apiKey.length<12||apiKey.length>4096||/[\r\n]/.test(apiKey))
  return report('DEV_SHEET_REST_GET_NOT_CONFIGURED');
 if(!readClipboardIds(clipboardText))
  return report('DEV_CLIPBOARD_EXPECTED_12_IDS_INVALID');
 let r;
 try{
  r=await get({method:'GET',hostname:'api.tally.so',path:API_PATH,
   headers:Object.freeze({
    Authorization:'Bearer '+apiKey,
    'tally-version':API_VERSION,Accept:'application/json'
   })
  });
 }catch(_){return report('DEV_SHEET_REST_GET_UNAVAILABLE');}
 if(!r||!Number.isInteger(r.statusCode)||r.statusCode<100||
    r.statusCode>599)
  return report('DEV_SHEET_REST_HTTP_INVALID');
 if(r.statusCode!==200)
  return report('DEV_SHEET_REST_HTTP_ERROR',{httpStatus:r.statusCode});
 if(typeof r.body!=='string'||!r.body||
    Buffer.byteLength(r.body,'utf8')>4*1024*1024)
  return report('DEV_SHEET_REST_BODY_INVALID');
 try{return compareRestAndClipboard(JSON.parse(r.body),clipboardText);}
 catch(_){return report('DEV_SHEET_REST_JSON_INVALID');}
}
module.exports={FORM_ID,PROJECT,EXPECTED_TEST_ROWS,readClipboardIds,
 compareRestAndClipboard,compareWithApi};
