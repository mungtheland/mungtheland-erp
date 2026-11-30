'use strict';
// Read-only interpretation of the DEV consolidated intake ledger.
// This ledger stores order/contract references but does NOT establish ERP approval.
const SHEET_ID='1KJ3p5G7bGfUex6zMpmMKl5pShHBZ3Rh7p0nYWTHTiM8';
const SHEET_NAME='통합접수대장';
const HEADERS=['접수키','상품신청 ID','입소계약 ID','접수일시','보호자명(테스트)',
 '반려견명(테스트)','서비스','상품','할인신청','계약서 연결','행동·건강 검토',
 '할인 검토','접수상태','결제확인','ERP반영','검토자','검토일시','비고'];
const fail=reason=>Object.freeze({status:'NEEDS_REVIEW',reason,writes:0,paymentEligible:false});
function inspectDevIntakeLedger({spreadsheetId,sheetName,headers,rows,paymentSubmissionId}={}){
 if(spreadsheetId!==SHEET_ID||sheetName!==SHEET_NAME||!Array.isArray(headers)||
  headers.length<HEADERS.length||HEADERS.some((x,i)=>headers[i]!==x)||
  !Array.isArray(rows))return fail('LEDGER_SCHEMA_UNVERIFIED');
 if(typeof paymentSubmissionId!=='string'||!/^[A-Za-z0-9._:-]{1,160}$/.test(paymentSubmissionId))
  return fail('PAYMENT_SUBMISSION_ID_INVALID');
 if(rows.some(r=>!Array.isArray(r)||r.length>headers.length))return fail('LEDGER_ROW_INVALID');
 const matches=rows.filter(r=>r[1]===paymentSubmissionId||r[0]===paymentSubmissionId);
 if(matches.length!==1)return fail(matches.length?'DUPLICATE_LEDGER_CANDIDATES':'NO_EXACT_LEDGER_REFERENCE');
 const r=matches[0];
 if(!r[1]||!r[2])return fail('ORDER_OR_CONTRACT_REFERENCE_MISSING');
 // Neither employee-confirmed text nor payment-confirmed text is a signed
 // contract or authenticated ERP approval. No link is authorized here.
 return Object.freeze({status:'NEEDS_REVIEW',reason:'TRUSTED_ERP_APPROVAL_AND_MAPPING_REQUIRED',
  orderReference:r[1],contractReference:r[2],writes:0,paymentEligible:false});
}
module.exports={inspectDevIntakeLedger,SHEET_ID,SHEET_NAME,HEADERS};
