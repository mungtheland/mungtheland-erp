'use strict';
// DEV read-only payment -> intake linkage audit. Never writes Sheets, tokens, payments or passes.
const fs=require('node:fs/promises');
const path=require('node:path');
const {createHash}=require('node:crypto');
const INTAKE_SHEET='1E0HjSRuAkiX1MNJBCllhewOH1kJ8pxHRHbVpccBFHnk';
const PAYMENT_SHEET='1bnBBzAEOKxk_YnSKKMpCL5iBYLT9-I8Op51N8W37Z2k';
const TOKEN=/^[A-Za-z0-9_-]{22,128}$/;
const ID=/^[A-Za-z0-9._:-]{1,160}$/;
const hash=s=>createHash('sha256').update(s).digest('hex');

const TOKEN_DIAGNOSTICS=Object.freeze([
 'TOKEN_FORMAT_INVALID','STORE_DIRECTORY_INVALID',
 'TOKEN_FILE_MISSING','TOKEN_FILE_UNREADABLE','TOKEN_FILE_NOT_REGULAR',
 'TOKEN_FILE_INVALID','TOKEN_RECORD_INVALID','TOKEN_REVOKED',
 'RESERVATION_FILE_MISSING','RESERVATION_FILE_UNREADABLE',
 'RESERVATION_FILE_NOT_REGULAR','RESERVATION_FILE_INVALID',
 'RESERVATION_RECORD_INVALID','UNSPECIFIED'
]);
// No path, token, ID or filesystem error message leaves the CLI.
// Keep all result categories fixed to prevent accidental secret disclosure.
const storeFailure=(code)=>Object.freeze({issue:code});
async function readPrivateDevJson(directory,basename,prefix){
 const file=path.join(directory,basename);
 let stat;
 try{stat=await fs.lstat(file);}
 catch(e){
  return storeFailure(e?.code==='ENOENT'?prefix+'_FILE_MISSING':
   prefix+'_FILE_UNREADABLE');
 }
 if(!stat.isFile()||stat.isSymbolicLink())
  return storeFailure(prefix+'_FILE_NOT_REGULAR');
 if(stat.size<=0||stat.size>8192)
  return storeFailure(prefix+'_FILE_INVALID');
 try{
  const raw=await fs.readFile(file,'utf8');
  const record=JSON.parse(raw);
  return record&&typeof record==='object'&&!Array.isArray(record)?
   {record}:storeFailure(prefix+'_FILE_INVALID');
 }catch(_){return storeFailure(prefix+'_FILE_INVALID');}
}
async function inspectDevTokenEvidence({directory,token,intakeCounts}){
 if(!TOKEN.test(token||''))return {issue:'TOKEN_FORMAT_INVALID'};
 try{
  const dir=await fs.lstat(directory);
  if(!dir.isDirectory()||dir.isSymbolicLink())
   return {issue:'STORE_DIRECTORY_INVALID'};
 }catch(_){return {issue:'STORE_DIRECTORY_INVALID'};}
 const tokenHash=hash(token);
 const t=await readPrivateDevJson(directory,'token-'+tokenHash+'.json','TOKEN');
 if(t.issue)return {issue:t.issue};
 const record=t.record;
 if(record.revoked===true)return {issue:'TOKEN_REVOKED'};
 if(record.tokenHash!==tokenHash||record.environment!=='DEV'||
    record.revoked!==false||record.version!==1||
    !ID.test(record.intakeSubmissionId||''))
  return {issue:'TOKEN_RECORD_INVALID'};
 const r=await readPrivateDevJson(directory,
  'intake-'+hash(record.intakeSubmissionId)+'.json','RESERVATION');
 if(r.issue)return {issue:r.issue};
 const res=r.record;
 if(res.tokenHash!==tokenHash||
    res.intakeSubmissionId!==record.intakeSubmissionId||
    res.environment!=='DEV'||res.version!==1)
  return {issue:'RESERVATION_RECORD_INVALID'};
 const n=intakeCounts.get(record.intakeSubmissionId);
 if(n!==1)return {issue:'INTAKE_SHEET_REFERENCE_MISSING_OR_DUPLICATE'};
 return {verified:true,intakeSubmissionId:record.intakeSubmissionId};
}
const EXTRA_DIAGNOSTICS=Object.freeze([
 ...TOKEN_DIAGNOSTICS,'INTAKE_SHEET_REFERENCE_MISSING_OR_DUPLICATE'
]);
async function audit({sheets,directory}){
 if(!directory||!path.isAbsolute(directory))throw Error('PRIVATE_DEV_DIRECTORY_REQUIRED');
 async function readDevSheet(label,spreadsheetId,range){
  try{return await sheets.spreadsheets.values.get({spreadsheetId,range});}
  catch(error){
   const code=Number(error?.code||error?.response?.status);
   const reason=code===403?'ACCESS_DENIED':code===404?'NOT_FOUND':code===401?'UNAUTHORIZED':code===429?'RATE_LIMIT':'READ_FAILED';
   throw Error('DEV_'+label+'_SHEET_'+reason+(code?' HTTP_'+code:''));
  }
 }
 const [payment,intake]=await Promise.all([
  readDevSheet('PAYMENT',PAYMENT_SHEET,"'DEV_결제서_응답'!A1:D1000"),
  readDevSheet('INTAKE',INTAKE_SHEET,"'시트1'!A1:A1000")
 ]);
 return auditDevPaymentRows({paymentRows:payment?.data?.values,intakeRows:intake?.data?.values,directory});
}
// Shared trusted Sheets snapshots prevent an audit-to-display race. No extra requests.
async function auditDevPaymentRows({paymentRows:p,intakeRows:i,directory}={}){
 if(!directory||!path.isAbsolute(directory))throw Error('PRIVATE_DEV_DIRECTORY_REQUIRED');
 if(!Array.isArray(p)||!Array.isArray(i)||p[0]?.[0]!=='Submission ID'||p[0]?.[3]!=='intakeLinkToken'||i[0]?.[0]!=='Submission ID')
  throw Error('DEV_SHEET_HEADER_MISMATCH');
 const intakeCounts=new Map();
 for(const row of i.slice(1))if(ID.test(row[0]||''))intakeCounts.set(row[0],(intakeCounts.get(row[0])||0)+1);
 // Replayed linkage tokens and duplicated payment IDs must not be treated as
 // verified links, even if their token material matches the DEV issuance store.
 const paymentCounts=new Map(),tokenCounts=new Map();
 for(const row of p.slice(1)){
  if(ID.test(row[0]||''))paymentCounts.set(row[0],(paymentCounts.get(row[0])||0)+1);
  if(typeof row[3]==='string'&&row[3])tokenCounts.set(row[3],(tokenCounts.get(row[3])||0)+1);
 }
 const results=[];
 for(const row of p.slice(1)){
  const submissionId=row[0];
  if(!ID.test(submissionId||''))continue;
  const token=row[3];
  let status='NEEDS_REVIEW',reason='TOKEN_MISSING',intakeSubmissionId=null;
  let diagnostic=null;
  if(paymentCounts.get(submissionId)>1)reason='PAYMENT_SUBMISSION_DUPLICATE';
  else if(token&&tokenCounts.get(token)>1)reason='TOKEN_REUSED_ACROSS_PAYMENTS';
  else if(token){
   reason='TOKEN_UNVERIFIED';
   const inspected=await inspectDevTokenEvidence({directory,token,intakeCounts});
   if(inspected.verified===true){
    status='INTAKE_REFERENCE_FOUND';reason='VERIFIED_DEV_LINK';
    intakeSubmissionId=inspected.intakeSubmissionId;
   }else if(inspected.issue==='INTAKE_SHEET_REFERENCE_MISSING_OR_DUPLICATE'){
    reason='INTAKE_SUBMISSION_UNVERIFIED';
    diagnostic=inspected.issue;
   }else diagnostic=EXTRA_DIAGNOSTICS.includes(inspected.issue)?
    inspected.issue:'UNSPECIFIED';
  }
  results.push({paymentSubmissionId:submissionId,status,reason,intakeSubmissionId,paymentEligible:false,writes:0,
   ...(diagnostic?{diagnostic}:{} )});
 }
 return results;
}
// No raw payment IDs, intake IDs or bearer-like link tokens in stdout.
// A trusted DEV token-store link is NOT verified contract/payment settlement.
const SAFE_REASONS=Object.freeze([
 'TOKEN_MISSING','TOKEN_UNVERIFIED','PAYMENT_SUBMISSION_DUPLICATE',
 'TOKEN_REUSED_ACROSS_PAYMENTS','INTAKE_SUBMISSION_UNVERIFIED',
 'VERIFIED_DEV_LINK'
]);
function summarizeDevPaymentLinkAudit(results){
 if(!Array.isArray(results)||results.length>1000||
    results.some(row=>!row||typeof row!=='object'||
     !SAFE_REASONS.includes(row.reason)||row.paymentEligible!==false||
     row.writes!==0||
     !['NEEDS_REVIEW','INTAKE_REFERENCE_FOUND'].includes(row.status)))
  return Object.freeze({
   status:'NEEDS_REVIEW',reason:'DEV_LINK_AUDIT_SUMMARY_UNVERIFIED',
   readOnly:true,writes:0,paymentEligible:false,passIssuable:false
  });
 const counts=Object.fromEntries(SAFE_REASONS.map(x=>[x,0]));
 const diagnostics=Object.fromEntries(EXTRA_DIAGNOSTICS.map(x=>[x,0]));
 for(const row of results){
  counts[row.reason]++;
  if(row.reason==='TOKEN_UNVERIFIED'||row.reason==='INTAKE_SUBMISSION_UNVERIFIED'){
   const kind=EXTRA_DIAGNOSTICS.includes(row.diagnostic)?row.diagnostic:'UNSPECIFIED';
   diagnostics[kind]++;
  }
 }
 return Object.freeze({
  status:'NEEDS_REVIEW',reason:'DEV_PAYMENT_LINK_COUNTS_ONLY',
  sourceFormId:'VpJWxM',environment:'DEV',
  responseCount:results.length,reasonCounts:Object.freeze(counts),
  tokenFailureDiagnosticCounts:Object.freeze(diagnostics),
  formatOrLinkReferenceOnly:true,readOnly:true,writes:0,
  paymentEligible:false,passIssuable:false,
  noRawPaymentIdsIntakeIdsOrTokensReturned:true
 });
}

async function main(){
 const {google}=require('googleapis');
 const directory=process.env.MD_DEV_INTAKE_LINK_DIRECTORY;
 const auth=new google.auth.GoogleAuth({scopes:['https://www.googleapis.com/auth/spreadsheets.readonly']});
 const sheets=google.sheets({version:'v4',auth});
 const results=await audit({sheets,directory});
 process.stdout.write(JSON.stringify(summarizeDevPaymentLinkAudit(results))+'\n');
 process.stdout.write('DEV_PAYMENT_LINK_AUDIT_COUNTS_ONLY; no IDs, no tokens, no writes\n');
}
if(require.main===module)main().catch(error=>{process.stderr.write('DEV_PAYMENT_LINK_AUDIT_FAILED '+String(error.message).replace(/[\r\n]/g,' ')+'\n');process.exitCode=1;});
module.exports={audit,auditDevPaymentRows,summarizeDevPaymentLinkAudit};
