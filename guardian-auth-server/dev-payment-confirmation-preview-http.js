'use strict';
// Loopback-only authenticated read-only HTTP adapter. Never approves payments.
const ID=/^[A-Za-z0-9._:-]{1,160}$/;
const isLoopback=v=>['127.0.0.1','::1','::ffff:127.0.0.1'].includes(v);
function createDevPaymentConfirmationPreviewHttpHandler({inspect,port=8787}={}){
 if(typeof inspect!=='function'||!Number.isInteger(port)||port<1024||port>65535)
  throw Error('DEV_CONFIRMATION_PREVIEW_NOT_CONFIGURED');
 return async function handle(req,res){
  const send=(status,body)=>{
   res.writeHead(status,{'Content-Type':'application/json; charset=utf-8',
    'Cache-Control':'no-store','Pragma':'no-cache',
    'X-Content-Type-Options':'nosniff','Vary':'Authorization'});
   res.end(JSON.stringify(body));
  };
  if(!isLoopback(req?.socket?.remoteAddress)){send(403,{error:'LOCAL_ONLY'});return;}
  const host=req?.headers?.host;
  if(!['localhost:'+port,'127.0.0.1:'+port].includes(host)){
   send(403,{error:'HOST_NOT_ALLOWED'});return;
  }
  const origin=req?.headers?.origin;
  if(origin&&origin!=='http://'+host){send(403,{error:'ORIGIN_NOT_ALLOWED'});return;}
  if(req.method!=='GET'){send(405,{error:'READ_ONLY'});return;}
  let url;
  try{url=new URL(req.url,'http://localhost:'+port);}
  catch(_){send(400,{error:'BAD_REQUEST'});return;}
  const param=url.searchParams.getAll('paymentSubmissionId');
  if(url.pathname!=='/api/dev/payment-confirmation/preview'||url.searchParams.size!==1||
    param.length!==1||!ID.test(param[0])){
   send(400,{error:'INVALID_DEV_SUBMISSION_ID'});return;
  }
  const bearer=/^Bearer ([^\s]+)$/.exec(req.headers.authorization||'');
  if(!bearer){send(401,{error:'AUTHENTICATION_REQUIRED'});return;}
  let outcome;
  try{outcome=await inspect({paymentSubmissionId:param[0],idToken:bearer[1]});}
  catch(_){send(503,{error:'DEV_PREFLIGHT_UNAVAILABLE'});return;}
  if(outcome?.status!=='BLOCKED'&&outcome?.status!=='PLAN_ONLY'){
   send(503,{error:'INVALID_PREFLIGHT_RESULT'});return;
  }
  if(outcome.writes!==0||outcome.paymentEligible!==false||outcome.passIssuable!==false||
    outcome.approvalPerformed===true){
   send(503,{error:'INVALID_PREFLIGHT_RESULT'});return;
  }
  if(outcome.status==='BLOCKED'){
   if(outcome.reason==='TRUSTED_AUTHENTICATION_REQUIRED'){send(401,{error:'AUTHENTICATION_REQUIRED'});return;}
   if(outcome.reason==='CO_OWNER_PERMISSION_REQUIRED'){send(403,{error:'ACCESS_DENIED'});return;}
   const allowed=['PREFLIGHT_NOT_CONFIGURED','DEV_REQUEST_INVALID','DEV_LINK_SNAPSHOT_INVALID',
    'PAYMENT_SUBMISSION_NOT_UNIQUE','DEV_INTAKE_LINK_NOT_VERIFIED',
    'TRUSTED_ERP_EVIDENCE_PORTS_REQUIRED','TRUSTED_ERP_APPROVAL_REQUIRED',
    'DEV_SETTLEMENT_EVIDENCE_ABSENT','DEV_SETTLEMENT_EVENT_INDEPENDENT_PROOF_REQUIRED',
    'DEV_SETTLEMENT_LEDGER_READ_UNAVAILABLE','DEV_SETTLEMENT_LEDGER_SCHEMA_INVALID',
    'DEV_SETTLEMENT_EVENTS_RECONCILIATION_REQUIRED','DEV_SETTLEMENT_EVENT_PROVENANCE_UNVERIFIED',
    'DEV_SETTLEMENT_EVENT_READ_INVALID',
    'SIGNED_CONTRACT_REQUIRED','INDEPENDENT_SETTLEMENT_VERIFICATION_REQUIRED',
    'COMPLETE_PAYMENT_HISTORY_REQUIRED','PREVIOUS_CONFIRMATION_REQUIRES_RECONCILIATION',
    'PAYMENT_POLICY_BLOCKED','PAYMENT_AMOUNT_MISMATCH','PAYMENT_METHOD_UNSUPPORTED',
    'PROVIDER_REFERENCE_ALREADY_USED','PAYMENT_ALREADY_CONFIRMED_FOR_TARGET',
    'REQUEST_ID_CONFLICT','REFERENCE_MAY_CONTAIN_ACCOUNT_OR_CARD_NUMBER',
    'TRUSTED_READ_UNAVAILABLE'];
   // All unanticipated policy diagnostics stay generic instead of leaking data.
   const reason=allowed.includes(outcome.reason)?outcome.reason:'PAYMENT_POLICY_BLOCKED';
   send(reason==='TRUSTED_READ_UNAVAILABLE'?503:200,{
    status:'BLOCKED',reason,readOnly:true,writes:0,paymentEligible:false,passIssuable:false
   });
   return;
  }
  if(outcome.reason!=='TRUSTED_EVIDENCE_PREFLIGHT_ONLY'||outcome.approvalPerformed!==false||
   typeof outcome.paymentSubmissionId!=='string'||outcome.paymentSubmissionId!==param[0]){
   send(503,{error:'INVALID_PREFLIGHT_RESULT'});return;
  }
  send(200,{status:'PLAN_ONLY',reason:'TRUSTED_EVIDENCE_PREFLIGHT_ONLY',
   paymentSubmissionId:outcome.paymentSubmissionId,
   readOnly:true,writes:0,paymentEligible:false,passIssuable:false,approvalPerformed:false});
 };
}
module.exports={createDevPaymentConfirmationPreviewHttpHandler};
