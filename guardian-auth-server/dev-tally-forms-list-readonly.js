'use strict';
// DEV-only, metadata-only diagnostic of accessible Tally forms.
// Never outputs unrelated form names, customer responses, tokens, URLs, or
// automatically treats a matching title as proof of the intended DEV form.
const PROJECT='mungtheland-guardian-test';
const EXPECTED_DEV_SLUG='OQGrdk';
const PREVIOUS_FORM_ID='F1Q94W';
const API_VERSION='2025-02-01';
const PATH='/forms?page=1&limit=500';
const SHORT_ID=/^[A-Za-z0-9_-]{4,100}$/;
function result(reason,detail={}){
 return Object.freeze({
  status:'NEEDS_REVIEW',reason,environment:'DEV',projectId:PROJECT,
  readOnly:true,writes:0,initialNewSpendBudgetKrw:0,
  sourceFormSlug:EXPECTED_DEV_SLUG,previousFormId:PREVIOUS_FORM_ID,
  productionFormUntouched:true,authorizedToUseDiscoveredId:false,
  questionIdsVerified:false,webhookFieldsMapped:false,
  historicalFormRevisionVerified:false,
  contractSignedVerified:false,paymentEligible:false,
  passIssuable:false,deploymentAllowed:false,...detail
 });
}
function isTitleCandidate(value){
 if(typeof value!=='string'||value.length>500)return false;
 return value.includes('멍더랜드')&&value.includes('입소')&&
  value.includes('계약서');
}
function inspectList(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||
  !Array.isArray(raw.items)||raw.items.length>500||
  raw.items.some(x=>!x||typeof x!=='object'||Array.isArray(x)||
    !SHORT_ID.test(x.id||'')||typeof x.name!=='string')||
  typeof raw.hasMore!=='boolean')
  return result('DEV_FORM_LIST_RESPONSE_INVALID');
 const ids=new Set();
 for(const item of raw.items){
  if(ids.has(item.id))return result('DEV_FORM_LIST_DUPLICATED_IDS');
  ids.add(item.id);
 }
 const candidateIds=raw.items.filter(x=>isTitleCandidate(x.name))
  .map(x=>x.id);
 // These IDs are owned-form METADATA, not verified source/contract proofs.
 // Only candidate IDs are returned, never names of other forms/workspaces.
 const detail={
  listedFormCount:raw.items.length,
  hasMore:raw.hasMore,
  foundPreviousFormId:ids.has(PREVIOUS_FORM_ID),
  foundExactDevShareSlugAsId:ids.has(EXPECTED_DEV_SLUG),
  candidateFormIds:Object.freeze(candidateIds.slice(0,12)),
  matchingTitleCount:candidateIds.length,
  potentialTitleAmbiguity:candidateIds.length!==1,
  formsListReadOnlyObserved:true
 };
 if(raw.hasMore)return result('DEV_FORM_LIST_MORE_PAGES_NOT_CHECKED',detail);
 if(ids.has(EXPECTED_DEV_SLUG))
  return result('DEV_SHARE_SLUG_SEEN_IN_FORMS_LIST_REVIEW_REQUIRED',detail);
 if(ids.has(PREVIOUS_FORM_ID))
  return result('DEV_PREVIOUS_ID_VISIBLE_QUESTIONS_404_REQUIRES_REVIEW',detail);
 if(candidateIds.length)
  return result('DEV_ID_CANDIDATES_NEED_TALLY_UI_CONFIRMATION',detail);
 return result('DEV_FORM_NOT_FOUND_IN_ACCESSIBLE_LIST',detail);
}
async function inspectAccessibleForms({get,apiKey,projectId=PROJECT}={}){
 if(projectId!==PROJECT||typeof get!=='function'||
    typeof apiKey!=='string'||apiKey.length<12||apiKey.length>4096||
    /[\r\n]/.test(apiKey))
  return result('DEV_FORM_LIST_GET_NOT_CONFIGURED');
 let r;
 try{
  r=await get({method:'GET',hostname:'api.tally.so',path:PATH,
   headers:Object.freeze({
    Authorization:'Bearer '+apiKey,
    'tally-version':API_VERSION,Accept:'application/json'
   })
  });
 }catch(_){return result('DEV_FORM_LIST_GET_UNAVAILABLE');}
 if(!r||!Number.isInteger(r.statusCode)||r.statusCode<100||
    r.statusCode>599)
  return result('DEV_FORM_LIST_HTTP_STATUS_INVALID');
 if(r.statusCode!==200)
  return result('DEV_FORM_LIST_GET_HTTP_ERROR',{httpStatus:r.statusCode});
 if(typeof r.body!=='string'||!r.body||
    Buffer.byteLength(r.body,'utf8')>2*1024*1024)
  return result('DEV_FORM_LIST_BODY_UNAVAILABLE');
 try{return inspectList(JSON.parse(r.body));}
 catch(_){return result('DEV_FORM_LIST_RESPONSE_INVALID');}
}
module.exports={PROJECT,EXPECTED_DEV_SLUG,PREVIOUS_FORM_ID,
 API_VERSION,PATH,inspectList,inspectAccessibleForms};
