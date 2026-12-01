'use strict';
// In-memory Google Sheets + isolated temporary token store. Never accesses live data.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {audit,auditDevPaymentRows,summarizeDevPaymentLinkAudit}=require('./dev-payment-link-audit');
const {createDevUniqueIntakeTokenStore}=require('./tally-payment-intake-unique-store');
const INTAKE_SHEET='1E0HjSRuAkiX1MNJBCllhewOH1kJ8pxHRHbVpccBFHnk';
const PAYMENT_SHEET='1bnBBzAEOKxk_YnSKKMpCL5iBYLT9-I8Op51N8W37Z2k';
const HEADER=['Submission ID','Respondent ID','Submitted at','intakeLinkToken'];
const VALID_TOKEN='abcdefghijklmnopqrstuvwxyz0123456789_-TEST';
const TEST_INTAKE='4aZj0ZA';
function sheetsFixture({payments=[],intakes=[['Submission ID'],[TEST_INTAKE]],denyPayment=false}={}){
 const requests=[];
 return {requests,sheets:{spreadsheets:{values:{get:async ({spreadsheetId,range})=>{
  requests.push({spreadsheetId,range});
  if(spreadsheetId===PAYMENT_SHEET){
   if(denyPayment){const e=Error('Permission denied');e.code=403;throw e;}
   return {data:{values:[HEADER,...payments]}};
  }
  if(spreadsheetId===INTAKE_SHEET)return {data:{values:intakes}};
  throw Error('UNEXPECTED_SHEET');
 }}}}};
}
async function withStore(run){
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'mungtheland-dev-audit-'));
 if(process.platform!=='win32')await fs.chmod(directory,0o700);
 try{
  const store=createDevUniqueIntakeTokenStore({directory});
  assert.equal(await store.storeTokenOnce({token:VALID_TOKEN,intakeSubmissionId:TEST_INTAKE,environment:'DEV'}),true);
  await run(directory);
 }finally{await fs.rm(directory,{recursive:true,force:true});}
}
const row=(submissionId,token)=>[submissionId,'respondent-test','2026-12-01 00:00:00',token];
test('a token issued in an isolated DEV store resolves uniquely, but never approves payment',async()=>{
 await withStore(async directory=>{
  const f=sheetsFixture({payments:[row('payment-valid',VALID_TOKEN)]});
  const result=await audit({sheets:f.sheets,directory});
  assert.deepEqual(result,[{paymentSubmissionId:'payment-valid',status:'INTAKE_REFERENCE_FOUND',reason:'VERIFIED_DEV_LINK',intakeSubmissionId:TEST_INTAKE,paymentEligible:false,writes:0}]);
  assert.equal(f.requests.length,2);
  assert.ok(f.requests.every(x=>x.range.includes('!A1:')));
 });
});
test('a missing token and a fabricated token are rejected',async()=>{
 await withStore(async directory=>{
  const f=sheetsFixture({payments:[row('payment-no-token',undefined),row('payment-fake','DEV-FAKE-TOKEN-PERSISTENCE-CHECK-20261201')]});
  const result=await audit({sheets:f.sheets,directory});
  assert.deepEqual(result.map(x=>x.reason),['TOKEN_MISSING','TOKEN_UNVERIFIED']);
  assert.ok(result.every(x=>x.status==='NEEDS_REVIEW'&&x.paymentEligible===false&&x.writes===0));
 });
});
test('a replayed issued token across two payments fails closed',async()=>{
 await withStore(async directory=>{
  const f=sheetsFixture({payments:[row('payment-1',VALID_TOKEN),row('payment-2',VALID_TOKEN)]});
  const result=await audit({sheets:f.sheets,directory});
  assert.deepEqual(result.map(x=>x.reason),['TOKEN_REUSED_ACROSS_PAYMENTS','TOKEN_REUSED_ACROSS_PAYMENTS']);
  assert.ok(result.every(x=>x.status==='NEEDS_REVIEW'));
 });
});
test('duplicate Tally submission IDs fail closed',async()=>{
 await withStore(async directory=>{
  const f=sheetsFixture({payments:[row('payment-dup',VALID_TOKEN),row('payment-dup','other-token-valid-123456789')]});
  const result=await audit({sheets:f.sheets,directory});
  assert.deepEqual(result.map(x=>x.reason),['PAYMENT_SUBMISSION_DUPLICATE','PAYMENT_SUBMISSION_DUPLICATE']);
 });
});
test('missing or duplicated source intake submission fails closed',async()=>{
 await withStore(async directory=>{
  for(const intakes of [[['Submission ID']],[['Submission ID'],[TEST_INTAKE],[TEST_INTAKE]]]){
   const f=sheetsFixture({payments:[row('payment-1',VALID_TOKEN)],intakes});
   const result=await audit({sheets:f.sheets,directory});
   assert.equal(result[0].status,'NEEDS_REVIEW');
   assert.equal(result[0].reason,'INTAKE_SUBMISSION_UNVERIFIED');
  }
 });
});
test('a tampered token record fails closed',async()=>{
 await withStore(async directory=>{
  const crypto=require('node:crypto');
  const file=path.join(directory,'token-'+crypto.createHash('sha256').update(VALID_TOKEN).digest('hex')+'.json');
  const record=JSON.parse(await fs.readFile(file,'utf8'));
  record.environment='PROD';
  await fs.writeFile(file,JSON.stringify(record),'utf8');
  const f=sheetsFixture({payments:[row('payment-1',VALID_TOKEN)]});
  const result=await audit({sheets:f.sheets,directory});
  assert.equal(result[0].reason,'TOKEN_UNVERIFIED');
  assert.equal(result[0].status,'NEEDS_REVIEW');
 });
});
test('DEV payment sheet 403 is identified without an attempted write',async()=>{
 await withStore(async directory=>{
  const f=sheetsFixture({denyPayment:true});
  await assert.rejects(audit({sheets:f.sheets,directory}),/DEV_PAYMENT_SHEET_ACCESS_DENIED HTTP_403/);
  assert.ok(f.requests.every(x=>x.spreadsheetId===INTAKE_SHEET||x.spreadsheetId===PAYMENT_SHEET));
 });
});
test('unexpected sheet headers prevent linkage',async()=>{
 await withStore(async directory=>{
  const f=sheetsFixture({payments:[row('payment-1',VALID_TOKEN)],intakes:[['Wrong header'],[TEST_INTAKE]]});
  await assert.rejects(audit({sheets:f.sheets,directory}),/DEV_SHEET_HEADER_MISMATCH/);
 });
});

test('shared payment and intake snapshots are audited without any additional Sheets request',async()=>{
 await withStore(async directory=>{
  const f=sheetsFixture({payments:[row('payment-valid',VALID_TOKEN)]});
  const paymentRows=[HEADER,row('payment-valid',VALID_TOKEN)];
  const intakeRows=[['Submission ID'],[TEST_INTAKE]];
  const result=await auditDevPaymentRows({paymentRows,intakeRows,directory});
  assert.equal(result.length,1);
  assert.equal(result[0].paymentSubmissionId,'payment-valid');
  assert.equal(result[0].intakeSubmissionId,TEST_INTAKE);
  assert.equal(result[0].status,'INTAKE_REFERENCE_FOUND');
  assert.equal(result[0].paymentEligible,false);
  assert.equal(result[0].writes,0);
  assert.equal(f.requests.length,0);
 });
});
test('shared snapshots with fabricated token and duplicate payment fail closed',async()=>{
 await withStore(async directory=>{
  const paymentRows=[HEADER,row('payment-duplicate',VALID_TOKEN),row('payment-duplicate','FAKE_TOKEN_12345678912345678')];
  const result=await auditDevPaymentRows({paymentRows,intakeRows:[['Submission ID'],[TEST_INTAKE]],directory});
  assert.deepEqual(result.map(r=>r.reason),['PAYMENT_SUBMISSION_DUPLICATE','PAYMENT_SUBMISSION_DUPLICATE']);
  assert.ok(result.every(r=>r.status==='NEEDS_REVIEW'&&r.paymentEligible===false&&r.writes===0));
 });
});


test('DEV link CLI summary does not expose payment IDs, intake IDs or secret tokens',()=>{
 const results=[
  {paymentSubmissionId:'PRIVATE_PAYMENT_1',intakeSubmissionId:'PRIVATE_INTAKE_1',
   status:'INTAKE_REFERENCE_FOUND',reason:'VERIFIED_DEV_LINK',writes:0,paymentEligible:false,
   token:'PRIVATE_TOKEN_ACCESS'},
  {paymentSubmissionId:'PRIVATE_PAYMENT_2',intakeSubmissionId:null,
   status:'NEEDS_REVIEW',reason:'TOKEN_MISSING',writes:0,paymentEligible:false}
 ];
 const result=summarizeDevPaymentLinkAudit(results);
 assert.equal(result.status,'NEEDS_REVIEW');
 assert.equal(result.responseCount,2);
 assert.equal(result.reasonCounts.VERIFIED_DEV_LINK,1);
 assert.equal(result.reasonCounts.TOKEN_MISSING,1);
 assert.equal(result.paymentEligible,false);
 assert.equal(result.passIssuable,false);
 assert.equal(result.writes,0);
 for(const privateValue of ['PRIVATE_PAYMENT','PRIVATE_INTAKE','PRIVATE_TOKEN'])
  assert.equal(JSON.stringify(result).includes(privateValue),false);
});
test('invalid or writer-capable DEV link summary is fail-closed',()=>{
 for(const result of [[{reason:'VERIFIED_DEV_LINK',status:'LINKED',writes:0,paymentEligible:false}],
  [{reason:'VERIFIED_DEV_LINK',status:'INTAKE_REFERENCE_FOUND',writes:1,paymentEligible:false}],
  [{reason:'UNEXPECTED_REASON',status:'NEEDS_REVIEW',writes:0,paymentEligible:false}],
  null]){
  const s=summarizeDevPaymentLinkAudit(result);
  assert.equal(s.reason,'DEV_LINK_AUDIT_SUMMARY_UNVERIFIED');
  assert.equal(s.passIssuable,false);
  assert.equal(s.paymentEligible,false);
  assert.equal(s.writes,0);
 }
});


test('missing server token record is diagnosed without reporting token or payment ID',async()=>{
 await withStore(async directory=>{
  const token='another-never-issued-token-123456789';
  const rows=[HEADER,row('PRIVATE_PAYMENT_MISSING_RECORD',token)];
  const result=await auditDevPaymentRows({paymentRows:rows,
   intakeRows:[['Submission ID'],[TEST_INTAKE]],directory});
  assert.equal(result[0].reason,'TOKEN_UNVERIFIED');
  assert.equal(result[0].diagnostic,'TOKEN_FILE_MISSING');
  const summary=summarizeDevPaymentLinkAudit(result);
  assert.equal(summary.reasonCounts.TOKEN_UNVERIFIED,1);
  assert.equal(summary.tokenFailureDiagnosticCounts.TOKEN_FILE_MISSING,1);
  assert.equal(JSON.stringify(summary).includes(token),false);
  assert.equal(JSON.stringify(summary).includes('PRIVATE_PAYMENT'),false);
  assert.equal(summary.paymentEligible,false);
  assert.equal(summary.passIssuable,false);
 });
});

test('revoked server token is blocked and diagnosed without disclosing it',async()=>{
 await withStore(async directory=>{
  const crypto=require('node:crypto');
  const file=path.join(directory,'token-'+crypto.createHash('sha256')
   .update(VALID_TOKEN).digest('hex')+'.json');
  const record=JSON.parse(await fs.readFile(file,'utf8'));
  record.revoked=true;
  await fs.writeFile(file,JSON.stringify(record));
  const result=await auditDevPaymentRows({paymentRows:[
   HEADER,row('PRIVATE_PAYMENT_REVOKED',VALID_TOKEN)
  ],intakeRows:[['Submission ID'],[TEST_INTAKE]],directory});
  assert.equal(result[0].reason,'TOKEN_UNVERIFIED');
  assert.equal(result[0].diagnostic,'TOKEN_REVOKED');
  const summary=summarizeDevPaymentLinkAudit(result);
  assert.equal(summary.tokenFailureDiagnosticCounts.TOKEN_REVOKED,1);
  assert.equal(JSON.stringify(summary).includes('PRIVATE_PAYMENT'),false);
 });
});

test('deleted intake reservation blocks link and has precise diagnostic',async()=>{
 await withStore(async directory=>{
  const crypto=require('node:crypto');
  const file=path.join(directory,'intake-'+crypto.createHash('sha256')
   .update(TEST_INTAKE).digest('hex')+'.json');
  await fs.unlink(file);
  const result=await auditDevPaymentRows({paymentRows:[
   HEADER,row('private-payment-invalid-reservation',VALID_TOKEN)
  ],intakeRows:[['Submission ID'],[TEST_INTAKE]],directory});
  assert.equal(result[0].reason,'TOKEN_UNVERIFIED');
  assert.equal(result[0].diagnostic,'RESERVATION_FILE_MISSING');
  const summary=summarizeDevPaymentLinkAudit(result);
  assert.equal(summary.tokenFailureDiagnosticCounts.RESERVATION_FILE_MISSING,1);
  assert.equal(summary.writes,0);
 });
});

test('invalid format is categorized without persisting or repairing input',async()=>{
 await withStore(async directory=>{
  const result=await auditDevPaymentRows({paymentRows:[
   HEADER,row('private-payment-invalid-format','not-a-server-token')
  ],intakeRows:[['Submission ID'],[TEST_INTAKE]],directory});
  assert.equal(result[0].reason,'TOKEN_UNVERIFIED');
  assert.equal(result[0].diagnostic,'TOKEN_FORMAT_INVALID');
  const summary=summarizeDevPaymentLinkAudit(result);
  assert.equal(summary.tokenFailureDiagnosticCounts.TOKEN_FORMAT_INVALID,1);
  assert.equal(summary.paymentEligible,false);
 });
});

test('missing or duplicate intake IDs remain blocked with failure count only',async()=>{
 await withStore(async directory=>{
  const result=await auditDevPaymentRows({paymentRows:[
   HEADER,row('private-payment-intake-missing',VALID_TOKEN)
  ],intakeRows:[['Submission ID']],directory});
  assert.equal(result[0].reason,'INTAKE_SUBMISSION_UNVERIFIED');
  assert.equal(result[0].diagnostic,'INTAKE_SHEET_REFERENCE_MISSING_OR_DUPLICATE');
  const summary=summarizeDevPaymentLinkAudit(result);
  assert.equal(summary.tokenFailureDiagnosticCounts.INTAKE_SHEET_REFERENCE_MISSING_OR_DUPLICATE,1);
  assert.equal(summary.passIssuable,false);
 });
});

test('untrusted diagnostic text never becomes output enum or secret',()=>{
 const r=summarizeDevPaymentLinkAudit([{
  paymentSubmissionId:'PRIVATE_ID',status:'NEEDS_REVIEW',
  reason:'TOKEN_UNVERIFIED',diagnostic:'Bearer PRIVATE_TOKEN_NEVER_PRINT',
  paymentEligible:false,writes:0
 }]);
 assert.equal(r.tokenFailureDiagnosticCounts.UNSPECIFIED,1);
 assert.equal(JSON.stringify(r).includes('PRIVATE'),false);
 assert.equal(r.paymentEligible,false);
 assert.equal(r.writes,0);
});
