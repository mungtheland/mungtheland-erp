'use strict';
// DEV-only Google Sheets evidence STRUCTURE check. No SDK / network / storage.
// Input may contain sensitive values. Never log, echo, hash for publication,
// preserve URLs, download a signature, or conclude signed terms were verified.
const SHEET='1E0HjSRuAkiX1MNJBCllhewOH1kJ8pxHRHbVpccBFHnk';
const FORM='OQGrdk';
const EFFECTIVE='2026-12-07';
const CONSENT_COLUMNS=Object.freeze([41,43,45,47,49]); // AP AR AT AV AX (0-based)
const OUTPUT=(reason,summary={})=>Object.freeze({
 status:'NEEDS_REVIEW',reason,environment:'DEV',
 initialNewSpendBudgetKrw:0,readOnly:true,writes:0,
 deploymentAllowed:false,sourceFormSlug:FORM,
 sourceAuthenticated:false,questionIdsVerified:false,
 displayedTermsAtSubmissionVerified:false,signatureOriginalBytesVerified:false,
 signatureOriginalImmutable:false,signerIdentityVerified:false,
 contractSignedVerified:false,erpApproved:false,paymentEligible:false,
 passIssuable:false,...summary
});
function validDay(day){
 if(typeof day!=='string'||! /^\d{4}-\d{2}-\d{2}$/.test(day))return false;
 const t=Date.parse(day+'T00:00:00Z');
 return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===day;
}
function hostOnlySignatureLink(urlString){
 if(typeof urlString!=='string'||urlString.length>8192)return false;
 try{
  const u=new URL(urlString);
  if(u.protocol!=='https:'||u.hostname!=='storage.tally.so'||
     u.port||u.username||u.password||u.hash)return false;
  for(const k of ['id','accessToken','signature']){
   if(u.searchParams.getAll(k).length!==1||
      !u.searchParams.get(k))return false;
  }
  return true;
 }catch(_){return false;}
}
function checkHeaders(h){
 if(!Array.isArray(h)||h.length!==53||
    h[0]!=='Submission ID'||h[1]!=='Respondent ID'||
    h[2]!=='Submitted at'||
    h[3]!=='보호자 성함을 입력해 주세요.')return false;
 const rules=[
  [40,'제1조부터 제8조까지',41,'(동의합니다)'],
  [42,'물림사고 발생 시',43,'(확인하였습니다)'],
  [44,'과거 물림·공격 이력',45,'(확인하였습니다)'],
  [46,'응급진료',47,'(동의합니다)'],
  [48,'개인정보 수집·이용',49,'(동의합니다)']
 ];
 for(const [question,part,answer,suffix] of rules){
  const a=h[question],b=h[answer];
  if(typeof a!=='string'||!a.includes(part)||
     b!==a+' '+suffix)return false;
 }
 return typeof h[50]==='string'&&h[50].includes('사진·영상')&&
  typeof h[51]==='string'&&h[51].includes('서명합니다')&&
  typeof h[52]==='string'&&h[52].includes('보호자 성함을 다시 입력');
}
function auditDevTallySheetEvidence({
 sourceSheetId=SHEET,sourceFormSlug=FORM,
 headers,rows,effectiveDate=EFFECTIVE,
 initialNewSpendBudgetKrw=0
}={}){
 if(initialNewSpendBudgetKrw!==0)
  return OUTPUT('DEV_SHEET_AUDIT_NEW_SPEND_NOT_ZERO');
 if(sourceSheetId!==SHEET||sourceFormSlug!==FORM)
  return OUTPUT('DEV_SHEET_AUDIT_SOURCE_NOT_DEV');
 if(!validDay(effectiveDate)||effectiveDate!==EFFECTIVE)
  return OUTPUT('DEV_SHEET_AUDIT_EFFECTIVE_DATE_INVALID');
 if(!checkHeaders(headers))
  return OUTPUT('DEV_SHEET_AUDIT_HEADERS_UNVERIFIED');
 if(!Array.isArray(rows)||!rows.length||rows.length>1000)
  return OUTPUT('DEV_SHEET_AUDIT_ROWS_INVALID');
 const ids=new Set(),signatures=new Set();
 let records=0,preEffectiveCount=0,invalidCount=0;
 let fiveTrueCount=0,nameMatchCount=0,signatureLinkCount=0;
 let marketingNotConsentedCount=0,marketingConsentedCount=0;
 for(const r of rows){
  if(!Array.isArray(r)||r.length<53){invalidCount++;continue;}
  const id=typeof r[0]==='string'?r[0].trim():'';
  const respondent=typeof r[1]==='string'?r[1].trim():'';
  const rawDay=typeof r[2]==='string'?r[2].slice(0,10):'';
  const name=typeof r[3]==='string'?r[3].trim():'';
  const signer=typeof r[52]==='string'?r[52].trim():'';
  const url=typeof r[51]==='string'?r[51].trim():'';
  const marketing=typeof r[50]==='string'?r[50].trim():'';
  const allFive=CONSENT_COLUMNS.every(n=>String(r[n]??'').trim().toUpperCase()==='TRUE');
  const nameMatch=!!name&&name===signer;
  const signatureLink=hostOnlySignatureLink(url);
  const validRow=!!id&&!!respondent&&validDay(rawDay)&&
   !ids.has(id)&&!!name&&nameMatch&&signatureLink&&
   !signatures.has(url)&&allFive&&
   (marketing==='동의함'||marketing==='동의하지 않음');
  if(id)ids.add(id);
  if(url)signatures.add(url);
  records++;
  if(validDay(rawDay)&&rawDay<effectiveDate)preEffectiveCount++;
  if(allFive)fiveTrueCount++;
  if(nameMatch)nameMatchCount++;
  if(signatureLink)signatureLinkCount++;
  if(marketing==='동의함')marketingConsentedCount++;
  if(marketing==='동의하지 않음')marketingNotConsentedCount++;
  if(!validRow)invalidCount++;
 }
 const summary={recordCount:records,invalidRecordCount:invalidCount,
  distinctSubmissionIds:ids.size,distinctSignatureReferences:signatures.size,
  fiveConsentTrueCount:fiveTrueCount,signerNameMatchesCount:nameMatchCount,
  signatureLinkFormatMatchesCount:signatureLinkCount,
  marketingConsentedCount,marketingNotConsentedCount,
  preEffectiveSubmissionCount:preEffectiveCount,
  sheetHeadersMatched:true,signatureUrlFormatOnly:true
 };
 if(invalidCount)
  return OUTPUT('DEV_SHEET_AUDIT_ROWS_REQUIRE_MANUAL_REVIEW',summary);
 if(preEffectiveCount)
  return OUTPUT('DEV_SHEET_AUDIT_ALL_ROWS_LINKED_BUT_PRE_EFFECTIVE',summary);
 return OUTPUT('DEV_SHEET_AUDIT_REFERENCE_ONLY_NOT_CONTRACT_PROOF',summary);
}
module.exports={SHEET,FORM,EFFECTIVE,CONSENT_COLUMNS,
 auditDevTallySheetEvidence,hostOnlySignatureLink};
