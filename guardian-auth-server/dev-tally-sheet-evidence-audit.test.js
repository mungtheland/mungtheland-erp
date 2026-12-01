'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {SHEET,FORM,EFFECTIVE,CONSENT_COLUMNS,
 auditDevTallySheetEvidence:audit,
 hostOnlySignatureLink:isTallyLink}=require('./dev-tally-sheet-evidence-audit');
function headers(){
 const a=Array.from({length:53},(_,i)=>'SYNTHETIC_FIELD_'+i);
 a[0]='Submission ID';a[1]='Respondent ID';a[2]='Submitted at';
 a[3]='보호자 성함을 입력해 주세요.';
 const questions={
  40:'위 멍더랜드 이용계약서 제1조부터 제8조까지의 내용을 확인하고 동의합니다.',
  42:'물림사고 발생 시 법적 책임을 확인하였습니다.',
  44:'본인은 과거 물림·공격 이력을 정확하게 고지합니다.',
  46:'보호자 연락이 닿지 않으면 응급진료에 동의합니다.',
  48:'입소 절차에 필요한 개인정보 수집·이용에 동의합니다.'
 };
 for(const [key,value] of Object.entries(questions))a[Number(key)]=value;
 for(const [q,v,s] of [[40,41,'동의합니다'],[42,43,'확인하였습니다'],
  [44,45,'확인하였습니다'],[46,47,'동의합니다'],[48,49,'동의합니다']])
  a[v]=a[q]+' ('+s+')';
 a[50]='홍보 사진·영상 게시 동의 여부';
 a[51]='본인은 확인하고 이에 서명합니다.';
 a[52]='계약서에 서명하는 보호자 성함을 다시 입력해 주세요.';
 return a;
}
const signature=(i)=>'https://storage.tally.so/private/SYNTHETIC-'+i+
 '.png?id=SYN-'+i+'&accessToken=NOT_REAL_'+i+'&signature=NOT_REAL_SIGNATURE_'+i;
function row(i,{date='2026-11-29',marketing='동의하지 않음'}={}){
 const a=Array(53).fill('');
 a[0]='TEST-ID-'+i;a[1]='TEST-RESP-'+i;
 a[2]=date+' 15:03:00';a[3]='SYN_PRIVATE_PERSON_'+i;
 for(const col of CONSENT_COLUMNS)a[col]='TRUE';
 a[50]=marketing;a[51]=signature(i);a[52]=a[3];
 return a;
}
const fixture=()=>({sourceSheetId:SHEET,sourceFormSlug:FORM,
 headers:headers(),rows:Array.from({length:12},(_,i)=>row(i+1))});
function safe(result){
 assert.equal(result.status,'NEEDS_REVIEW');
 assert.equal(result.environment,'DEV');
 assert.equal(result.readOnly,true);assert.equal(result.writes,0);
 assert.equal(result.initialNewSpendBudgetKrw,0);
 for(const k of ['deploymentAllowed','sourceAuthenticated',
  'questionIdsVerified','displayedTermsAtSubmissionVerified',
  'signatureOriginalBytesVerified','signatureOriginalImmutable',
  'signerIdentityVerified','contractSignedVerified','erpApproved',
  'paymentEligible','passIssuable'])assert.equal(result[k],false);
 const str=JSON.stringify(result);
 for(const secret of ['SYN_PRIVATE_PERSON','SYNTHETIC-1.png',
  'NOT_REAL_SIGNATURE','accessToken','TEST-ID-', 'TEST-RESP-'])
  assert.equal(str.includes(secret),false);
}
test('12 pre-effective synthetic rows are linked but not signed-contract proof',()=>{
 const r=audit(fixture());safe(r);
 assert.equal(EFFECTIVE,'2026-12-07');assert.equal(FORM,'OQGrdk');
 assert.equal(r.reason,'DEV_SHEET_AUDIT_ALL_ROWS_LINKED_BUT_PRE_EFFECTIVE');
 assert.equal(r.recordCount,12);assert.equal(r.invalidRecordCount,0);
 assert.equal(r.preEffectiveSubmissionCount,12);
 assert.equal(r.fiveConsentTrueCount,12);
 assert.equal(r.distinctSubmissionIds,12);
 assert.equal(r.distinctSignatureReferences,12);
 assert.equal(r.signatureLinkFormatMatchesCount,12);
 assert.equal(r.signerNameMatchesCount,12);
 assert.equal(r.marketingNotConsentedCount,12);
});
test('even after effective date, reference metadata is NOT terms evidence',()=>{
 const x=fixture();x.rows=x.rows.map((_,i)=>row(i+1,{date:'2026-12-08'}));
 const r=audit(x);safe(r);
 assert.equal(r.reason,'DEV_SHEET_AUDIT_REFERENCE_ONLY_NOT_CONTRACT_PROOF');
 assert.equal(r.preEffectiveSubmissionCount,0);
});
test('both marketing selections are valid and separate from five consents',()=>{
 const x=fixture();x.rows[0][50]='동의함';
 const r=audit(x);safe(r);
 assert.equal(r.marketingConsentedCount,1);
 assert.equal(r.marketingNotConsentedCount,11);
 assert.equal(r.fiveConsentTrueCount,12);
});
test('mismatched or duplicate submission IDs cause review without echoing ID',()=>{
 const x=fixture();x.rows[1][0]=x.rows[0][0];
 const r=audit(x);safe(r);
 assert.equal(r.invalidRecordCount,1);
 assert.equal(r.reason,'DEV_SHEET_AUDIT_ROWS_REQUIRE_MANUAL_REVIEW');
 assert.equal(r.distinctSubmissionIds,11);
});
test('duplicate signed-link reference is not proof of 2 independent signatures',()=>{
 const x=fixture();x.rows[1][51]=x.rows[0][51];
 const r=audit(x);safe(r);
 assert.equal(r.reason,'DEV_SHEET_AUDIT_ROWS_REQUIRE_MANUAL_REVIEW');
 assert.equal(r.distinctSignatureReferences,11);
 assert.equal(r.signatureLinkFormatMatchesCount,12);
});
test('a single missing or FALSE required consent fails closed',()=>{
 for(const idx of CONSENT_COLUMNS){
  for(const v of ['',false,'FALSE','UNCHECKED']){
   const x=fixture();x.rows[0][idx]=v;
   const r=audit(x);safe(r);
   assert.equal(r.reason,'DEV_SHEET_AUDIT_ROWS_REQUIRE_MANUAL_REVIEW');
   assert.equal(r.fiveConsentTrueCount,11);
  }
 }
});
test('same row signer name mismatch blocks despite stored signature URL',()=>{
 const x=fixture();x.rows[0][52]='PRIVATE_ANOTHER_PERSON';
 const r=audit(x);safe(r);
 assert.equal(r.reason,'DEV_SHEET_AUDIT_ROWS_REQUIRE_MANUAL_REVIEW');
 assert.equal(r.signerNameMatchesCount,11);
});
test('a URL cannot use http, another host, spoofed subdomain or credentials',()=>{
 for(const url of [
  'http://storage.tally.so/private/a.png?id=a&accessToken=b&signature=c',
  'https://storage.tally.so.evil.example/private/a.png?id=a&accessToken=b&signature=c',
  'https://evil.example/private/a.png?id=a&accessToken=b&signature=c',
  'https://user:pass@storage.tally.so/private/a.png?id=a&accessToken=b&signature=c',
  'file:///tmp/fake.png',
  '//storage.tally.so/private/a.png?id=a&accessToken=b&signature=c'
 ])assert.equal(isTallyLink(url),false);
});
test('missing, duplicate or empty signing URL parameters are rejected',()=>{
 for(const url of [
  'https://storage.tally.so/private/a.png',
  'https://storage.tally.so/private/a.png?id=a&accessToken=b',
  'https://storage.tally.so/private/a.png?id=a&accessToken=b&signature=',
  'https://storage.tally.so/private/a.png?id=a&accessToken=b&signature=c&id=d',
  'https://storage.tally.so/private/a.png?id=a&accessToken=b&signature=c#extra'
 ])assert.equal(isTallyLink(url),false);
 assert.equal(isTallyLink(signature(1)),true);
});
test('malformed URL does not trigger remote fetch or throw',()=>{
 for(const bad of [null,{},undefined,21,'invalid','a'.repeat(10000)])
  assert.equal(isTallyLink(bad),false);
 const x=fixture();x.rows[3][51]='not-a-url';
 const r=audit(x);safe(r);
 assert.equal(r.invalidRecordCount,1);
});
test('unexpected marketing option or missing name triggers review',()=>{
 for(const col of [3,50,52]){
  const x=fixture();x.rows[0][col]='';
  const r=audit(x);safe(r);
  assert.equal(r.invalidRecordCount,1);
 }
});
test('date before terms is detected, and invalid calendar day blocks',()=>{
 const a=fixture();a.rows[0]=row(1,{date:'2026-12-07'});
 const r=audit(a);safe(r);
 assert.equal(r.preEffectiveSubmissionCount,11);
 const x=fixture();x.rows[0][2]='2026-02-30 11:00:00';
 const bad=audit(x);safe(bad);
 assert.equal(bad.reason,'DEV_SHEET_AUDIT_ROWS_REQUIRE_MANUAL_REVIEW');
});
test('nonzero proposed infrastructure budget is blocked before processing input',()=>{
 for(const initialNewSpendBudgetKrw of [1,-1,'0',null,0.01]){
  const r=audit({...fixture(),initialNewSpendBudgetKrw});safe(r);
  assert.equal(r.reason,'DEV_SHEET_AUDIT_NEW_SPEND_NOT_ZERO');
 }
});
test('other form and spreadsheet are never read or accepted as DEV evidence',()=>{
 for(const values of [
  {sourceFormSlug:'PRzER1'},{sourceFormSlug:'VpJWxM'},
  {sourceSheetId:'PRODUCTION_SHEET'}
 ]){
  const r=audit({...fixture(),...values});safe(r);
  assert.equal(r.reason,'DEV_SHEET_AUDIT_SOURCE_NOT_DEV');
 }
});
test('swapped/missing consent question headers reject schema drift',()=>{
 for(const idx of [0,1,2,3,40,41,42,43,44,45,46,47,48,49,50,51,52]){
  const x=fixture();x.headers[idx]='ALTERED';
  const r=audit(x);safe(r);
  assert.equal(r.reason,'DEV_SHEET_AUDIT_HEADERS_UNVERIFIED');
 }
});
test('missing or extra malformed records and no data are rejected safely',()=>{
 for(const rows of [[],null,[null],[[]],Array(1001).fill(row(1))]){
  const r=audit({...fixture(),rows});safe(r);
  assert.ok(['DEV_SHEET_AUDIT_ROWS_INVALID',
   'DEV_SHEET_AUDIT_ROWS_REQUIRE_MANUAL_REVIEW'].includes(r.reason));
 }
});
