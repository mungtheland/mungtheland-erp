'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createDevPaymentReviewService,createDevPaymentReviewHttpHandler}=require('./dev-payment-review-list');
const PAYMENT='1bnBBzAEOKxk_YnSKKMpCL5iBYLT9-I8Op51N8W37Z2k';
const INTAKE='1E0HjSRuAkiX1MNJBCllhewOH1kJ8pxHRHbVpccBFHnk';
const paymentHeader=['Submission ID','Respondent ID','Submitted at','intakeLinkToken','보호자 성함','보호자 휴대전화 번호','반려견 이름','입소 신청 및 이용계약서를 작성하셨나요?','어떤 서비스를 이용하시겠습니까?','이용하실 상품을 선택해 주세요.','정기권 이용 횟수를 선택해 주세요.','유치원 이용 시작 예정일을 선택해 주세요.','유치원 일일권 이용 예정일을 선택해 주세요.'];
const intakeHeader=['Submission ID','Respondent ID','Submitted at','보호자 성함을 입력해 주세요.','보호자 휴대전화 번호를 입력해 주세요.','비상연락처를 입력해 주세요','비상연락자와의 관계를 입력해 주세요.','반려견 이름을 입력해 주세요.'];
const a=(submissionId,status,reason,intakeSubmissionId=null)=>({paymentSubmissionId:submissionId,status,reason,intakeSubmissionId,writes:0,paymentEligible:false});
const p=(id,guardian,dog,token='SECRET_TOKEN_DO_NOT_SEND')=>[id,'respondent','2026-12-01 04:58:45',token,guardian,'01000000000',dog,'작성 완료','강아지 유치원','일일권',null,null,'2026-12-02'];
const i=(id,guardian,dog)=>[id,'respondent','2026-11-29',guardian,'01000000000','01000000000',null,dog];
function fixture({payments=[p('2j2Z97L','TEST-MVP54-10 보호자','TEST-MVP54-10 반려견')],intakes=[i('o9JOLlM','TEST-MVP54-10 보호자','TEST-MVP54-10 반려견')],auditRows=[a('2j2Z97L','INTAKE_REFERENCE_FOUND','VERIFIED_DEV_LINK','o9JOLlM')],badHeaders=false,auditFn}={}){
 const calls=[];
 const sheets={spreadsheets:{values:{get:async({spreadsheetId,range})=>{
  calls.push({spreadsheetId,range});
  if(spreadsheetId===PAYMENT)return {data:{values:[badHeaders?['broken']:paymentHeader,...payments]}};
  if(spreadsheetId===INTAKE)return {data:{values:[intakeHeader,...intakes]}};
  throw Error('UNEXPECTED_SOURCE');
 }}}};
 const service=createDevPaymentReviewService({sheets,directory:'C:\\tmp\\DEV',auditFn:auditFn||(async()=>auditRows)});
 return {service,calls};
}
function req({method='GET',authorization='Bearer authenticated-test',host='localhost:8787',remoteAddress='127.0.0.1',origin}={}){
 return {method,headers:{host,authorization,...(origin?{origin}:{})},socket:{remoteAddress}};
}
function res(){
 let statusCode,headers,body;
 return {writeHead(c,h){statusCode=c;headers=h;},end(v){body=v;},
  get result(){return {statusCode,headers,body:JSON.parse(body)};}};
}
const auth=async token=>token==='authenticated-test'?
 {verified:true,status:'active',role:'co-owner',subjectId:'owner-one'}:
 {verified:false,status:'inactive',role:'guest',subjectId:'unknown'};
const handler=service=>createDevPaymentReviewHttpHandler({service,authenticatePartnerPayment:auth,partnerSubjectIds:['owner-one','owner-two']});
test('verified payment and matching intake are displayed without linkage token or phone',async()=>{
 const f=fixture();const list=await f.service.list();
 assert.equal(list.environment,'DEV');assert.equal(list.readOnly,true);
 assert.equal(list.rows.length,1);
 assert.equal(list.rows[0].status,'INTAKE_REFERENCE_FOUND');
 assert.equal(list.rows[0].intakeSubmissionId,'o9JOLlM');
 assert.equal(list.rows[0].guardianName,'TEST-MVP54-10 보호자');
 assert.equal(list.rows[0].paymentEligible,false);
 assert.equal(list.rows[0].writes,0);
 assert.equal(JSON.stringify(list).includes('SECRET_TOKEN_DO_NOT_SEND'),false);
 assert.equal(JSON.stringify(list).includes('01000000000'),false);
 assert.equal(f.calls.length,2);
});
test('name mismatch fails closed even when hashed token audit found a reference',async()=>{
 const f=fixture({payments:[p('2j2Z97L','Different Guardian','TEST-MVP54-10 반려견')]});
 const x=(await f.service.list()).rows[0];
 assert.equal(x.status,'NEEDS_REVIEW');
 assert.equal(x.reason,'PROFILE_FIELDS_MISMATCH');
 assert.equal(x.intakeSubmissionId,null);
});
test('legacy, fake, missing-token and lost-store responses remain review-only',async()=>{
 const f=fixture({
  payments:[p('xVG4R95','A','A',null),p('vXRpeJD','B','B'),p('xVGoZxo','C','C')],
  auditRows:[a('xVG4R95','NEEDS_REVIEW','TOKEN_MISSING'),a('vXRpeJD','NEEDS_REVIEW','TOKEN_UNVERIFIED'),a('xVGoZxo','NEEDS_REVIEW','TOKEN_UNVERIFIED')]
 });
 const list=await f.service.list();
 assert.deepEqual(list.rows.map(x=>x.status),['NEEDS_REVIEW','NEEDS_REVIEW','NEEDS_REVIEW']);
 assert.ok(list.rows.every(x=>x.intakeSubmissionId===null&&x.writes===0));
});
test('schema or audit snapshot mismatch fails closed',async()=>{
 await assert.rejects(fixture({badHeaders:true}).service.list(),/DEV_PAYMENT_SCHEMA_MISMATCH/);
 await assert.rejects(fixture({auditRows:[]}).service.list(),/DEV_PAYMENT_AUDIT_SNAPSHOT_MISMATCH/);
});
test('co-owner can read only after authenticating and response never caches',async()=>{
 const r=res();await handler(fixture().service)(req(),r);
 assert.equal(r.result.statusCode,200);
 assert.equal(r.result.headers['Cache-Control'],'no-store');
 assert.equal(r.result.body.rows[0].paymentSubmissionId,'2j2Z97L');
});
test('missing and invalid identity are blocked before reading any rows',async()=>{
 const f=fixture();const handle=handler(f.service);
 const missing=res();await handle(req({authorization:''}),missing);
 assert.equal(missing.result.statusCode,401);
 const bad=res();await handle(req({authorization:'Bearer invalid-test'}),bad);
 assert.equal(bad.result.statusCode,403);
 assert.equal(f.calls.length,0);
});
test('remote client, spoofed host, foreign origin and POST are denied',async()=>{
 const handle=handler(fixture().service);
 for(const [request,expected] of [
  [req({remoteAddress:'192.168.1.2'}),403],
  [req({host:'remote.example:8787'}),403],
  [req({origin:'https://evil.example'}),403],
  [req({method:'POST'}),405]
 ]){const r=res();await handle(request,r);assert.equal(r.result.statusCode,expected);}
});
test('read failures return 503 without exposing details',async()=>{
 const handle=handler({list:async()=>{throw Error('TOKEN_SECRET_AND_GOOGLE_ERROR');}});
 const r=res();await handle(req(),r);
 assert.equal(r.result.statusCode,503);
 assert.equal(JSON.stringify(r.result.body).includes('TOKEN_SECRET'),false);
});

test('review and token audit use identical server-owned snapshots with exactly two Sheets reads',async()=>{
 let seen;
 const f=fixture({auditFn:async options=>{
  seen=options;
  return [a('2j2Z97L','INTAKE_REFERENCE_FOUND','VERIFIED_DEV_LINK','o9JOLlM')];
 }});
 const list=await f.service.list();
 assert.equal(list.rows[0].status,'INTAKE_REFERENCE_FOUND');
 assert.equal(seen.paymentRows[1][0],'2j2Z97L');
 assert.equal(seen.paymentRows[1][3],'SECRET_TOKEN_DO_NOT_SEND');
 assert.equal(seen.intakeRows[1][0],'o9JOLlM');
 assert.equal(f.calls.length,2);
 assert.deepEqual(f.calls.map(x=>x.spreadsheetId).sort(),[INTAKE,PAYMENT].sort());
});
test('forged verification claiming a payment grant or write is rejected before display',async()=>{
 for(const override of [
  {paymentEligible:true},
  {writes:1},
  {status:'LINK_READY'},
  {status:'INTAKE_REFERENCE_FOUND',reason:'TOKEN_UNVERIFIED'},
  {status:'INTAKE_REFERENCE_FOUND',intakeSubmissionId:null},
  {status:'NEEDS_REVIEW',intakeSubmissionId:'o9JOLlM'}
 ]){
  const f=fixture({auditRows:[{...a('2j2Z97L','INTAKE_REFERENCE_FOUND','VERIFIED_DEV_LINK','o9JOLlM'),...override}]});
  await assert.rejects(f.service.list(),/DEV_PAYMENT_AUDIT_SNAPSHOT_MISMATCH/);
 }
});
test('an audit result for a different response cannot be paired with current details',async()=>{
 const f=fixture({auditRows:[a('other-submission','INTAKE_REFERENCE_FOUND','VERIFIED_DEV_LINK','o9JOLlM')]});
 await assert.rejects(f.service.list(),/DEV_PAYMENT_AUDIT_SNAPSHOT_MISMATCH/);
});


test('missing server-issued token record is shown as fixed review-only diagnostic',async()=>{
 const f=fixture({
  payments:[p('private-dev-payment','A','A','PRIVATE_ORPHAN_TOKEN_123456789012345')],
  auditRows:[{...a('private-dev-payment','NEEDS_REVIEW','TOKEN_UNVERIFIED'),
   diagnostic:'TOKEN_FILE_MISSING'}]
 });
 const result=await f.service.list();
 const row=result.rows[0];
 assert.equal(row.status,'NEEDS_REVIEW');
 assert.equal(row.reason,'TOKEN_UNVERIFIED');
 assert.equal(row.linkDiagnostic,'TOKEN_FILE_MISSING');
 assert.equal(row.intakeSubmissionId,null);
 assert.equal(row.paymentEligible,false);
 assert.equal(row.writes,0);
 const raw=JSON.stringify(result);
 assert.equal(raw.includes('PRIVATE_ORPHAN_TOKEN'),false);
 assert.equal(raw.includes('01000000000'),false);
});

test('unknown diagnostic data cannot leak token, PII or storage paths',async()=>{
 const malicious='Bearer PRIVATE_LINK_TOKEN_AND_STORAGE_PATH';
 const f=fixture({
  payments:[p('private-test-payment','A','A')],
  auditRows:[{...a('private-test-payment','NEEDS_REVIEW','TOKEN_UNVERIFIED'),
   diagnostic:malicious}]
 });
 const result=await f.service.list();
 assert.equal(result.rows[0].linkDiagnostic,null);
 assert.equal(JSON.stringify(result).includes(malicious),false);
 assert.equal(result.rows[0].status,'NEEDS_REVIEW');
});

test('even a forged missing-file diagnostic on a linked row is never a payment grant',async()=>{
 const f=fixture({auditRows:[{
  ...a('2j2Z97L','INTAKE_REFERENCE_FOUND','VERIFIED_DEV_LINK','o9JOLlM'),
  diagnostic:'TOKEN_FILE_MISSING'
 }]});
 const row=(await f.service.list()).rows[0];
 assert.equal(row.status,'INTAKE_REFERENCE_FOUND');
 assert.equal(row.linkDiagnostic,null);
 assert.equal(row.paymentEligible,false);
 assert.equal(row.writes,0);
});

test('DEV review HTML has safe staff label and no automatic orphan repair',async()=>{
 const html=await require('node:fs/promises').readFile(
  require('node:path').join(__dirname,'dev-payment-review.html'),'utf8');
 assert.equal(html.includes("TOKEN_FILE_MISSING:'서버 발급 토큰 보관 파일 없음"),true);
 assert.equal(html.includes('자동복구 금지'),true);
 assert.equal(html.includes('Object.hasOwn(linkReviewMessages,item.linkDiagnostic)'),true);
});
