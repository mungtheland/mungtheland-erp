'use strict';
// Read-only Tally DEV intake contract *source* diagnostics.
// Google Sheets responses alone cannot prove signed original, version,
// contract acceptance semantics or immutable preservation.
const SHEET_ID='1E0HjSRuAkiX1MNJBCllhewOH1kJ8pxHRHbVpccBFHnk';
const RANGE="'시트1'!A1:BA1000";
const REQUIRED_COLUMNS=53;
const ID=/^[A-Za-z0-9._:-]{1,160}$/;
const FIELDS=Object.freeze({
 0:'Submission ID',
 3:'보호자 성함을 입력해 주세요.',
 41:'위 멍더랜드 이용계약서 제1조부터 제8조까지의 내용을 확인하고 동의합니다. (동의합니다)',
 43:'반려견 간 물림사고 발생 시 유치원이 합리적인 안전관리 의무를 이행하였고 고의·과실이 없는 경우, 관련 보호자들의 법적 책임관계에 따라 손해배상을 해결하는 것을 원칙으로 하며, 유치원에 고의·과실이 있는 경우에는 법적 책임이 면제되지 않음을 확인하였습니다. (확인하였습니다)',
 45:'본인은 반려견의 과거 물림·공격 이력, 행동 특성, 질병 및 건강상태를 사실대로 작성하였으며, 중요한 정보를 고의 또는 과실로 누락하여 사고가 발생한 경우 관계 법령에 따라 책임을 부담할 수 있음을 확인합니다. (확인하였습니다)',
 47:'반려견에게 부상 또는 건강 이상이 발생한 경우 유치원이 보호자에게 연락하고 필요한 조치를 실시하며, 긴급상황에서 보호자와 연락이 닿지 않을 경우 동물병원 이송 및 필요한 응급진료를 의뢰할 수 있음에 동의합니다. 진료비는 사고 원인과 귀책사유에 따라 부담합니다. (동의합니다)',
 49:'멍더랜드의 입소 신청, 계약 체결 및 이행, 반려견 관리, 보호자 연락, 사고 대응을 위한 개인정보 수집·이용 내용을 확인하고 동의합니다. (동의합니다)',
 51:'본인은 위 신청서의 내용을 사실대로 작성하였으며, 멍더랜드 이용계약 및 필수 동의사항을 확인하고 이에 서명합니다.',
 52:'계약서에 서명하는 보호자 성함을 다시 입력해 주세요.'
});
const CONSENT_COLUMNS=Object.freeze([41,43,45,47,49]);
function blocked(reason,details={}){
 return Object.freeze({status:'NEEDS_REVIEW',reason,environment:'DEV',
  contractSignedVerified:false,erpApproved:false,
  paymentEligible:false,passIssuable:false,writes:0,readOnly:true,...details});
}
function validUrlReference(x){
 if(typeof x!=='string'||x.length<12||x.length>4096)return false;
 try{
  const u=new URL(x);
  return u.protocol==='https:'&&!!u.hostname&&!u.username&&!u.password;
 }catch(_){return false;}
}
function createDevIntakeContractSourceReadiness({sheets,spreadsheetId=SHEET_ID}={}){
 if(spreadsheetId!==SHEET_ID||typeof sheets?.spreadsheets?.values?.get!=='function')
  throw Error('DEV_CONTRACT_SOURCE_READER_NOT_CONFIGURED');
 return Object.freeze({async inspect(intakeSubmissionId){
  if(typeof intakeSubmissionId!=='string'||!ID.test(intakeSubmissionId))
   return blocked('DEV_INTAKE_SUBMISSION_ID_INVALID');
  let rows;
  try{
   const v=await sheets.spreadsheets.values.get({spreadsheetId:SHEET_ID,range:RANGE});
   rows=v?.data?.values;
  }catch(_){return blocked('DEV_CONTRACT_SOURCE_READ_UNAVAILABLE');}
  if(!Array.isArray(rows)||rows.length<1||rows.length>1000||
   !Array.isArray(rows[0])||rows[0].length!==REQUIRED_COLUMNS||
   Object.entries(FIELDS).some(([i,label])=>rows[0][Number(i)]!==label)||
   rows.slice(1).some(r=>!Array.isArray(r)||r.length>REQUIRED_COLUMNS))
   return blocked('DEV_CONTRACT_SOURCE_SCHEMA_INVALID');
  const matches=rows.slice(1).filter(r=>r[0]===intakeSubmissionId);
  if(matches.length===0)return blocked('DEV_CONTRACT_SOURCE_ROW_ABSENT');
  if(matches.length!==1)return blocked('DEV_CONTRACT_SOURCE_DUPLICATE');
  const row=matches[0];
  const selectedCount=CONSENT_COLUMNS.filter(i=>row[i]===true||
   (typeof row[i]==='string'&&row[i].trim().toUpperCase()==='TRUE')).length;
  const signatureReferenceHttps=validUrlReference(row[51]);
  const name=typeof row[3]==='string'?row[3].trim():'';
  const signer=typeof row[52]==='string'?row[52].trim():'';
  const signerMatchesGuardian=!!name&&signer===name;
  // Do not echo names, contract URL, phone or untrusted consent strings.
  const summary=Object.freeze({
   requiredConsentSelectionsPresent:selectedCount,
   requiredConsentSelectionsExpected:CONSENT_COLUMNS.length,
   signatureReferenceHttps,
   signerMatchesGuardian,
   contractVersionVerified:false,
   originalSignaturePreservedVerified:false,
   signatureDigestVerified:false
  });
  if(selectedCount!==CONSENT_COLUMNS.length)
   return blocked('DEV_CONTRACT_CONSENT_SELECTIONS_MISSING',summary);
  if(!signatureReferenceHttps)
   return blocked('DEV_CONTRACT_SIGNATURE_REFERENCE_MISSING',summary);
  if(!signerMatchesGuardian)
   return blocked('DEV_CONTRACT_SIGNER_MISMATCH',summary);
  // Even complete sheet answers are NOT a verified signed original.
  return blocked('DEV_CONTRACT_ORIGINAL_AND_VERSION_UNVERIFIED',summary);
 }});
}
module.exports={SHEET_ID,RANGE,FIELDS,CONSENT_COLUMNS,createDevIntakeContractSourceReadiness};
