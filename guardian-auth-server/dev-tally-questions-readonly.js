'use strict';
// Inspect CURRENT DEV Tally question IDs via a single authenticated GET.
// Does not read submissions, URLs, signature bytes, contract terms or secrets.
// No GET result may approve a historic contract or a payment/pass issuance.
const {PROJECT,FORM_ID,API_VERSION}=
 require('./dev-tally-form-metadata-readonly');
const PATH='/forms/'+FORM_ID+'/questions';
const SAFE_ID=/^[A-Za-z0-9_.:-]{3,180}$/;
const CATEGORIES=Object.freeze([
 ['contract','제1조부터 제8조까지의 내용을 확인하고 동의합니다'],
 ['safety','물림사고 발생 시 유치원이 합리적인 안전관리 의무'],
 ['disclosure','본인은 반려견의 과거 물림·공격 이력'],
 ['emergency','반려견에게 부상 또는 건강 이상이 발생한 경우'],
 ['privacy','입소 신청, 계약 체결 및 이행, 반려견 관리'],
 ['marketing','홍보 채널에 반려견의 사진·영상을 게시'],
 ['signature','이용계약 및 필수 동의사항을 확인하고 이에 서명합니다'],
 ['signerName','계약서에 서명하는 보호자 성함을 다시 입력해 주세요']
]);
function report(reason,extra={}){
 return Object.freeze({
  status:'NEEDS_REVIEW',reason,environment:'DEV',projectId:PROJECT,
  sourceFormId:FORM_ID,readOnly:true,writes:0,
  initialNewSpendBudgetKrw:0,productionFormUntouched:true,
  questionCatalogObserved:false,questionIdsLinkedToCurrentForm:false,
  webhookFieldsMapped:false,historicalFormRevisionVerified:false,
  originalSignedContractArchived:false,contractSignedVerified:false,
  paymentEligible:false,passIssuable:false,deploymentAllowed:false,...extra
 });
}
function readQuestionCatalog(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||
   !Array.isArray(raw.questions)||raw.questions.length<1||
   raw.questions.length>2000)
  return report('DEV_QUESTIONS_RESPONSE_INVALID');
 const matched=new Map();let collisions=0,invalid=0;
 for(const q of raw.questions){
  if(!q||typeof q!=='object'||Array.isArray(q)||
     typeof q.title!=='string'){invalid++;continue;}
  const norm=q.title.replace(/\s+/g,' ').trim();
  const groups=CATEGORIES.filter(([,fragment])=>norm.includes(fragment));
  if(q.isDeleted===true||groups.length===0)continue;
  if(groups.length!==1||!SAFE_ID.test(q.id||'')||
     (q.formId!==undefined&&q.formId!==FORM_ID)||
     (q.fields!==undefined&&!Array.isArray(q.fields))){invalid++;continue;}
  const key=groups[0][0];
  if(matched.has(key)){collisions++;continue;}
  const fields=Array.isArray(q.fields)?q.fields:[];
  if(fields.length>100||
     fields.some(f=>!f||typeof f!=='object'||
       !SAFE_ID.test(f.uuid||'')||
       (f.blockGroupUuid!==undefined&&!SAFE_ID.test(f.blockGroupUuid)))){
   invalid++;continue;
  }
  const unique=new Set(fields.map(f=>f.uuid));
  if(unique.size!==fields.length){invalid++;continue;}
  matched.set(key,Object.freeze({
   category:key,questionId:q.id,
   fieldUuids:Object.freeze(fields.map(f=>f.uuid))
  }));
 }
 const matches=CATEGORIES.map(([key])=>matched.get(key)).filter(Boolean);
 const missing=CATEGORIES.map(([key])=>key).filter(key=>!matched.has(key));
 const details={
  totalQuestionRecords:raw.questions.length,
  recognizedQuestionCount:matches.length,
  duplicateCategoryCount:collisions,invalidQuestionCount:invalid,
  missingCategories:Object.freeze(missing),
  currentQuestionCandidates:Object.freeze(matches)
 };
 if(collisions||invalid||missing.length)
  return report('DEV_QUESTIONS_CATALOG_REQUIRES_REVIEW',details);
 return report('DEV_CURRENT_QUESTIONS_OBSERVED_ONLY',{
  ...details,questionCatalogObserved:true,
  questionIdsLinkedToCurrentForm:true,
  // Catalog IDs are authoritative for current form questions, NOT
  // historical submission version or webhook response field keys.
  webhookFieldsMapped:false
 });
}
async function inspectDevQuestionsWithGet({get,apiKey,projectId=PROJECT}={}){
 if(projectId!==PROJECT||typeof get!=='function'||
    typeof apiKey!=='string'||apiKey.length<12||apiKey.length>4096||
    /[\r\n]/.test(apiKey))
  return report('DEV_QUESTIONS_GET_NOT_CONFIGURED');
 let r;
 try{
  r=await get({
   method:'GET',hostname:'api.tally.so',path:PATH,
   headers:Object.freeze({
    Authorization:'Bearer '+apiKey,
    'tally-version':API_VERSION,Accept:'application/json'
   })
  });
 }catch(_){return report('DEV_QUESTIONS_GET_UNAVAILABLE');}
 // Report only the HTTP status category; NEVER include the response body,
 // Authorization header, URL query, proxy error details or API key.
 if(!r||!Number.isInteger(r.statusCode)||r.statusCode<100||
    r.statusCode>599)
  return report('DEV_QUESTIONS_GET_INVALID_HTTP_STATUS');
 if(r.statusCode!==200){
  const status=r.statusCode;
  const code=status===400?'BAD_REQUEST':
   status===401?'AUTH_INVALID':
   status===403?'ACCESS_FORBIDDEN':
   status===404?'FORM_NOT_FOUND':
   status===429?'RATE_LIMITED':
   status>=500?'SERVER_ERROR':'OTHER_FAILURE';
  return report('DEV_QUESTIONS_HTTP_'+code,{httpStatus:status});
 }
 if(!r.body||(typeof r.body==='string'&&
    Buffer.byteLength(r.body,'utf8')>2*1024*1024))
  return report('DEV_QUESTIONS_GET_EMPTY_OR_OVERSIZED_RESPONSE');
 try{
  return readQuestionCatalog(typeof r.body==='string'?
    JSON.parse(r.body):r.body);
 }catch(_){return report('DEV_QUESTIONS_RESPONSE_INVALID');}
}
module.exports={PROJECT,FORM_ID,PATH,CATEGORIES,
 readQuestionCatalog,inspectDevQuestionsWithGet};
