'use strict';
// DEV synthetic-only. Uses real local token store & audit functions with
// in-memory Sheets; no live Tally/Sheets/ERP writes, auth secrets or PII.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {createDevUniqueIntakeTokenStore}=require('./tally-payment-intake-unique-store');
const {createDevPaymentReviewService}=require('./dev-payment-review-list');
const {createDevPaymentConfirmationDryRun}=require('./dev-payment-confirmation-dry-run');
const P='1bnBBzAEOKxk_YnSKKMpCL5iBYLT9-I8Op51N8W37Z2k';
const I='1E0HjSRuAkiX1MNJBCllhewOH1kJ8pxHRHbVpccBFHnk';
const TOKEN='synthetic-opaque-token-abcdefghijklmnopqrstuvwxyz123456';
const OTHER='synthetic-second-token-abcdefghijklmnopqrstuvwxyz123456';
const APP='synthetic-intake-20261207',PAY='synthetic-payment-20261207';
const ph=['Submission ID','Respondent ID','Submitted at','intakeLinkToken',
 '보호자 성함','보호자 휴대전화 번호','반려견 이름',
 '입소 신청 및 이용계약서를 작성하셨나요?',
 '어떤 서비스를 이용하시겠습니까?','이용하실 상품을 선택해 주세요.',
 '정기권 이용 횟수를 선택해 주세요.',
 '유치원 이용 시작 예정일을 선택해 주세요.',
 '유치원 일일권 이용 예정일을 선택해 주세요.'];
const ih=['Submission ID','Respondent ID','Submitted at',
 '보호자 성함을 입력해 주세요.','보호자 휴대전화 번호를 입력해 주세요.',
 '비상연락처를 입력해 주세요','비상연락자와의 관계를 입력해 주세요.',
 '반려견 이름을 입력해 주세요.'];
const payment=(id=PAY,token=TOKEN,name='SYNTHETIC_OWNER',dog='SYNTHETIC_DOG')=>
 [id,'synthetic-respondent','2026-12-07 18:00:00',token,name,
  '01000000000',dog,'작성 완료','유치원','일일권','','','2026-12-08'];
const intake=(id=APP,name='SYNTHETIC_OWNER',dog='SYNTHETIC_DOG')=>
 [id,'synthetic-respondent','2026-12-07 17:00:00',name,
  '01000000000','01000000000','친구',dog];
async function temp(run){
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'mung-synthetic-e2e-'));
 if(process.platform!=='win32')await fs.chmod(directory,0o700);
 try{await run({directory,store:createDevUniqueIntakeTokenStore({directory})});}
 finally{await fs.rm(directory,{recursive:true,force:true});}
}
async function review(directory,pRows=[payment()],iRows=[intake()]){
 const requests=[];
 const sheets={spreadsheets:{values:{get:async({spreadsheetId,range})=>{
  requests.push({spreadsheetId,range});
  if(spreadsheetId===P)return {data:{values:[ph,...pRows]}};
  if(spreadsheetId===I)return {data:{values:[ih,...iRows]}};
  throw Error('NOT_DEV_SHEET');
 }}}};
 const list=await createDevPaymentReviewService({sheets,directory}).list();
 assert.equal(list.environment,'DEV');assert.equal(list.readOnly,true);
 assert.equal(list.writes,0);assert.equal(requests.length,2);
 assert.deepEqual(requests.map(r=>r.spreadsheetId).sort(),[P,I].sort());
 const json=JSON.stringify(list);
 assert.equal(json.includes(TOKEN),false);assert.equal(json.includes(OTHER),false);
 assert.equal(json.includes('01000000000'),false);
 for(const row of list.rows){assert.equal(row.writes,0);assert.equal(row.paymentEligible,false);}
 return list;
}
async function preview(list){
 let events=0,erp=0;
 const gate=createDevPaymentConfirmationDryRun({
  partnerSubjectIds:['synthetic-owner-A','synthetic-owner-B'],
  authenticate:async t=>t==='synthetic-auth'?
   {verified:true,status:'active',role:'co-owner',subjectId:'synthetic-owner-A'}:null,
  readLinkedPayments:async()=>list,
  inspectEvidenceEvents:async()=>{events++;return {
   status:'BLOCKED',reason:'DEV_SETTLEMENT_EVIDENCE_ABSENT',
   verifiedSettlement:false,readOnly:true,writes:0,paymentEligible:false,
   passIssuable:false};},
  loadTrustedApplication:async()=>{erp++;throw Error('MUST_NOT_READ_ERP');}
 });
 const result=await gate.inspect({paymentSubmissionId:PAY,idToken:'synthetic-auth'});
 assert.equal(result.status,'BLOCKED');assert.equal(result.writes,0);
 assert.equal(result.paymentEligible,false);assert.equal(result.passIssuable,false);
 assert.equal(erp,0);return {reason:result.reason,events};
}
test('issued DEV token links intake to payment; independent settlement still blocks',()=>temp(async({directory,store})=>{
 assert.equal(await store.storeTokenOnce({token:TOKEN,intakeSubmissionId:APP,environment:'DEV'}),true);
 assert.equal((await store.lookupToken(TOKEN)).intakeSubmissionId,APP);
 const list=await review(directory);
 assert.equal(list.rows[0].status,'INTAKE_REFERENCE_FOUND');
 assert.equal(list.rows[0].reason,'VERIFIED_DEV_LINK');
 assert.equal(list.rows[0].intakeSubmissionId,APP);
 const r=await preview(list);
 assert.equal(r.reason,'DEV_SETTLEMENT_EVIDENCE_ABSENT');
 assert.equal(r.events,1);
}));
test('existing token persists after restart and cannot reissue different token for intake',()=>temp(async({directory,store})=>{
 assert.equal(await store.storeTokenOnce({token:TOKEN,intakeSubmissionId:APP,environment:'DEV'}),true);
 const restarted=createDevUniqueIntakeTokenStore({directory});
 assert.equal((await restarted.lookupToken(TOKEN)).intakeSubmissionId,APP);
 assert.equal(await restarted.storeTokenOnce({token:OTHER,intakeSubmissionId:APP,environment:'DEV'}),false);
 assert.equal((await review(directory)).rows[0].status,'INTAKE_REFERENCE_FOUND');
}));
test('no payment token blocks link and never reads settlement evidence',()=>temp(async({directory})=>{
 const list=await review(directory,[payment(PAY,'')]);
 assert.equal(list.rows[0].status,'NEEDS_REVIEW');
 assert.equal(list.rows[0].reason,'TOKEN_MISSING');
 assert.equal((await preview(list)).reason,'DEV_INTAKE_LINK_NOT_VERIFIED');
}));
test('orphan payment token cannot silently regenerate local server token',()=>temp(async({directory})=>{
 const before=await fs.readdir(directory);
 const list=await review(directory);
 assert.equal(list.rows[0].status,'NEEDS_REVIEW');
 assert.equal(list.rows[0].linkDiagnostic,'TOKEN_FILE_MISSING');
 assert.equal((await preview(list)).reason,'DEV_INTAKE_LINK_NOT_VERIFIED');
 assert.deepEqual(await fs.readdir(directory),before);
}));
test('one server token reused across payment submissions blocks both',()=>temp(async({directory,store})=>{
 assert.equal(await store.storeTokenOnce({token:TOKEN,intakeSubmissionId:APP,environment:'DEV'}),true);
 const list=await review(directory,[payment(),payment('synthetic-payment-replayed')]);
 assert.deepEqual(list.rows.map(x=>x.reason),[
  'TOKEN_REUSED_ACROSS_PAYMENTS','TOKEN_REUSED_ACROSS_PAYMENTS']);
 assert.ok(list.rows.every(x=>x.status==='NEEDS_REVIEW'&&x.intakeSubmissionId===null));
 assert.equal((await preview(list)).reason,'DEV_INTAKE_LINK_NOT_VERIFIED');
}));
test('guardian or dog mismatch is never linked despite verified token',()=>temp(async({directory,store})=>{
 assert.equal(await store.storeTokenOnce({token:TOKEN,intakeSubmissionId:APP,environment:'DEV'}),true);
 for(const p of [payment(PAY,TOKEN,'DIFFERENT_OWNER'),
                   payment(PAY,TOKEN,'SYNTHETIC_OWNER','DIFFERENT_DOG')]){
  const list=await review(directory,[p]);
  assert.equal(list.rows[0].reason,'PROFILE_FIELDS_MISMATCH');
  assert.equal(list.rows[0].status,'NEEDS_REVIEW');
  assert.equal(list.rows[0].intakeSubmissionId,null);
  assert.equal((await preview(list)).reason,'DEV_INTAKE_LINK_NOT_VERIFIED');
 }
}));
test('duplicate source intake ID requires manual review',()=>temp(async({directory,store})=>{
 assert.equal(await store.storeTokenOnce({token:TOKEN,intakeSubmissionId:APP,environment:'DEV'}),true);
 const list=await review(directory,[payment()],[intake(),intake()]);
 assert.equal(list.rows[0].reason,'INTAKE_SUBMISSION_UNVERIFIED');
 assert.equal(list.rows[0].status,'NEEDS_REVIEW');
 assert.equal((await preview(list)).reason,'DEV_INTAKE_LINK_NOT_VERIFIED');
}));
test('PROD issuer input rejected without writing local token files',()=>temp(async({directory,store})=>{
 assert.equal(await store.storeTokenOnce({token:TOKEN,intakeSubmissionId:APP,environment:'PROD'}),false);
 assert.deepEqual(await fs.readdir(directory),[]);
 const list=await review(directory);
 assert.equal(list.rows[0].linkDiagnostic,'TOKEN_FILE_MISSING');
 assert.equal(list.rows[0].paymentEligible,false);
}));
