'use strict';
// Loopback-only co-owner-authenticated DEV ERP/contract source diagnostic API.
const ID=/^[A-Za-z0-9._:-]{1,160}$/;
const loopback=x=>['127.0.0.1','::1','::ffff:127.0.0.1'].includes(x);
const REASONS=new Set([
 'DEV_PAYMENT_SUBMISSION_ID_INVALID','DEV_LINKED_PAYMENT_SOURCE_INVALID',
 'DEV_PAYMENT_SUBMISSION_NOT_UNIQUE','DEV_INTAKE_REFERENCE_NOT_VERIFIED',
 'DEV_ERP_CONTRACT_SOURCES_UNTRUSTED','DEV_ERP_CONTRACT_TRUSTED_READ_UNAVAILABLE',
 'DEV_ERP_AND_CONTRACT_VERIFICATION_PENDING'
]);
const ERP_REASONS=new Set([
 'DEV_ERP_MAPPING_ROW_ABSENT','DEV_ERP_MAPPING_REQUIRES_REVIEW',
 'DEV_ERP_MAPPING_DUPLICATE','DEV_ERP_MAPPING_READ_UNAVAILABLE',
 'DEV_ERP_MAPPING_SCHEMA_INVALID','DEV_ERP_MAPPING_STATUS_UNVERIFIED',
 'DEV_ERP_MAPPING_INCOMPLETE','TRUSTED_ERP_APPROVAL_AND_CONTRACT_REQUIRED'
]);
const CONTRACT_REASONS=new Set([
 'DEV_CONTRACT_SOURCE_ROW_ABSENT','DEV_CONTRACT_SOURCE_DUPLICATE',
 'DEV_CONTRACT_SOURCE_READ_UNAVAILABLE','DEV_CONTRACT_SOURCE_SCHEMA_INVALID',
 'DEV_CONTRACT_CONSENT_SELECTIONS_MISSING','DEV_CONTRACT_SIGNATURE_REFERENCE_MISSING',
 'DEV_CONTRACT_SIGNER_MISMATCH','DEV_CONTRACT_ORIGINAL_AND_VERSION_UNVERIFIED'
]);
function createDevErpContractHttpHandler({service,authenticatePartnerPayment,partnerSubjectIds,port=8787}={}){
 if(typeof service?.inspect!=='function'||typeof authenticatePartnerPayment!=='function'||
  !Array.isArray(partnerSubjectIds)||partnerSubjectIds.length!==2||
  new Set(partnerSubjectIds).size!==2||partnerSubjectIds.some(x=>typeof x!=='string'||!ID.test(x))||
  !Number.isInteger(port)||port<1024||port>65535)
  throw Error('DEV_ERP_CONTRACT_HTTP_NOT_CONFIGURED');
 const send=(res,status,result)=>{
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8',
   'Cache-Control':'no-store','Pragma':'no-cache','Vary':'Authorization',
   'X-Content-Type-Options':'nosniff'});
  res.end(JSON.stringify(result));
 };
 return async function handle(req,res){
  if(!loopback(req?.socket?.remoteAddress)){send(res,403,{error:'LOCAL_ONLY'});return;}
  const host=req?.headers?.host;
  if(!['localhost:'+port,'127.0.0.1:'+port].includes(host)){send(res,403,{error:'HOST_NOT_ALLOWED'});return;}
  if(req?.headers?.origin&&req.headers.origin!=='http://'+host){
   send(res,403,{error:'ORIGIN_NOT_ALLOWED'});return;
  }
  if(req.method!=='GET'){send(res,405,{error:'READ_ONLY'});return;}
  let id;
  try{
   const url=new URL(req.url,'http://localhost:'+port);
   const values=url.searchParams.getAll('paymentSubmissionId');
   if(url.pathname!=='/api/dev/erp-contract/readiness'||url.searchParams.size!==1||
    values.length!==1||!ID.test(values[0]))throw Error('BAD_ID');
   id=values[0];
  }catch(_){send(res,400,{error:'INVALID_PAYMENT_SUBMISSION_ID'});return;}
  const token=/^Bearer ([^\s]+)$/.exec(req.headers.authorization||'');
  if(!token){send(res,401,{error:'AUTHENTICATION_REQUIRED'});return;}
  let principal;
  try{principal=await authenticatePartnerPayment(token[1]);}
  catch(_){send(res,401,{error:'AUTHENTICATION_REQUIRED'});return;}
  if(!principal||principal.verified!==true||principal.status!=='active'||
   principal.role!=='co-owner'||!partnerSubjectIds.includes(principal.subjectId)){
   send(res,403,{error:'ACCESS_DENIED'});return;
  }
  let result;
  try{result=await service.inspect(id);}
  catch(_){send(res,503,{error:'DEV_ERP_CONTRACT_READ_UNAVAILABLE'});return;}
  if(result?.status!=='NEEDS_REVIEW'||result.environment!=='DEV'||
   result.readOnly!==true||result.erpApproved!==false||
   result.contractSignedVerified!==false||result.paymentEligible!==false||
   result.passIssuable!==false||result.writes!==0||
   !REASONS.has(result.reason)|| (result.paymentSubmissionId!=null&&result.paymentSubmissionId!==id)){
   send(res,503,{error:'DEV_ERP_CONTRACT_RESULT_UNVERIFIED'});return;
  }
  // Strict output projection; no raw signature references, names or phone data.
  send(res,200,{
   status:'NEEDS_REVIEW',reason:result.reason,readOnly:true,writes:0,
   paymentEligible:false,passIssuable:false,
   erpApproved:false,contractSignedVerified:false,
   erpMappingReason:ERP_REASONS.has(result.erpMappingReason)?result.erpMappingReason:null,
   contractSourceReason:CONTRACT_REASONS.has(result.contractSourceReason)?result.contractSourceReason:null,
   sourceRequiredConsentsPresent:
    Number.isInteger(result.sourceRequiredConsentsPresent)&&
    result.sourceRequiredConsentsPresent>=0&&result.sourceRequiredConsentsPresent<=5?
     result.sourceRequiredConsentsPresent:null,
   sourceSignatureHttps:result.sourceSignatureHttps===true,
   sourceSignerNameMatches:result.sourceSignerNameMatches===true,
   contractVersionVerified:false,originalSignaturePreservedVerified:false
  });
 };
}
module.exports={createDevErpContractHttpHandler};
