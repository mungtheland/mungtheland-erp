'use strict';
// Unwired V2 preflight. Only fixed GETs. Never issues a token or opens a form.
// The caller must supply a trusted Firebase co-owner authenticator.
const https=require('node:https');
const {PROJECT,PATHS:V1_PATHS,API_VERSION,INTAKE_FORM_ID}=require('./dev-tally-test-only-pair-readonly');
const {PAYMENT_FORM_ID,parseV2IssueBaseline}=require('./dev-test-only-v2-source');
const PATHS=Object.freeze([V1_PATHS[0],
 '/forms/OQ5zYk/questions','/forms/OQ5zYk/submissions?page=1&limit=20&filter=all']);
const report=(reason,details={})=>Object.freeze({
 status:'NEEDS_REVIEW',reason,environment:'DEV_TEST_ONLY',
 sourceIntakeFormId:INTAKE_FORM_ID,sourcePaymentFormId:PAYMENT_FORM_ID,
 readOnly:true,writes:0,newSpendKrw:0,noRawSourceValuesReturned:true,
 authenticatedCoOwnerVerified:false,issueBaselineVerified:false,
 storageAclVerified:false,tokenIssued:false,referenceWasIssuedByServerVerified:false,
 referenceTamperProof:false,referenceReplayProtected:false,
 legallyValidContractVerified:false,independentSettlementVerified:false,
 erpApproved:false,paymentEligible:false,passIssuable:false,deploymentAllowed:false,...details
});
const validId=x=>typeof x==='string'&&x.length>=1&&x.length<=160&&!/[^A-Za-z0-9._:-]/.test(x);
function strictV2Get({method,hostname,path,headers}={}){
 if(method!=='GET'||hostname!=='api.tally.so'||!PATHS.includes(path))
  return Promise.reject(Error('V2_GET_PATH_DENIED'));
 return new Promise((resolve,reject)=>{
  const req=https.request({protocol:'https:',hostname:'api.tally.so',port:443,
   method:'GET',path,headers,timeout:12000},res=>{
   if(res.statusCode!==200){res.resume();resolve({statusCode:res.statusCode,body:''});return;}
   const parts=[];let size=0;
   res.on('data',chunk=>{size+=chunk.length;if(size>2097152)req.destroy(Error('V2_BODY_LIMIT'));
    else parts.push(chunk);});
   res.on('end',()=>resolve({statusCode:200,body:Buffer.concat(parts).toString('utf8')}));
   res.on('error',()=>reject(Error('V2_READ_UNAVAILABLE')));
   res.on('aborted',()=>reject(Error('V2_READ_UNAVAILABLE')));
  });
  req.on('timeout',()=>req.destroy(Error('V2_TIMEOUT')));
  req.on('error',()=>reject(Error('V2_READ_UNAVAILABLE')));
  req.end();
 });
}
function createV2IssuePreflight({mode,projectId,apiKey,authenticate,allowedSubjectIds,get=strictV2Get}={}){
 if(mode!=='DEV_TEST_ONLY_READ_ONLY'||projectId!==PROJECT||
  typeof apiKey!=='string'||apiKey.length<12||apiKey.length>4096||/[\r\n]/.test(apiKey)||
  typeof authenticate!=='function'||typeof get!=='function'||
  !Array.isArray(allowedSubjectIds)||allowedSubjectIds.length!==2||
  !allowedSubjectIds.every(validId)||new Set(allowedSubjectIds).size!==2)
  throw Error('V2_PREFLIGHT_NOT_CONFIGURED');
 const allowed=new Set(allowedSubjectIds);
 async function inspectPrivate({idToken}={}){
  if(typeof idToken!=='string'||!idToken||idToken.length>4096)
   return report('V2_CO_OWNER_REQUIRED',{getRequests:0});
  let principal;
  try{principal=await authenticate(idToken);}catch(_){return report('V2_CO_OWNER_REQUIRED',{getRequests:0});}
  if(principal?.verified!==true||principal.status!=='active'||principal.role!=='co-owner'||
   !allowed.has(principal.subjectId))return report('V2_CO_OWNER_REQUIRED',{getRequests:0});
  let requests=0;
  const safe=reason=>report(reason,{authenticatedCoOwnerVerified:true,getRequests:requests});
  const pages=[];
  for(const path of PATHS){
   let res;
   try{requests++;res=await get({method:'GET',hostname:'api.tally.so',path,
    headers:Object.freeze({Authorization:'Bearer '+apiKey,'tally-version':API_VERSION,Accept:'application/json'})});}
   catch(_){return safe('V2_GET_UNAVAILABLE');}
   if(res?.statusCode!==200)return safe('V2_GET_NON_SUCCESS');
   if(typeof res.body!=='string'||!res.body||Buffer.byteLength(res.body,'utf8')>2097152)
    return safe('V2_GET_BODY_INVALID');
   try{pages.push(JSON.parse(res.body));}catch(_){return safe('V2_GET_JSON_INVALID');}
  }
  const parsed=parseV2IssueBaseline({intakePage:pages[0],catalog:pages[1],paymentPage:pages[2]});
  if(!parsed.candidate)return safe(parsed.reason);
  return {report:report('V2_ISSUE_BASELINE_VERIFIED_ONLY',{
   authenticatedCoOwnerVerified:true,issueBaselineVerified:true,getRequests:requests,
   intakeCompletedCount:1,paymentSubmissionCount:0,hiddenFieldCount:2
  }),candidate:parsed.candidate};
 }
 async function inspect(input){
  const result=await inspectPrivate(input);
  return result.report||result;
 }
 // Server-internal only. Never serialize inspectPrivate to an HTTP response.
 return Object.freeze({inspect,inspectPrivate});
}
module.exports={PATHS,strictV2Get,createV2IssuePreflight};
