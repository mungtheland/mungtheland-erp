'use strict';
// Mount into the existing loopback-only guardian-auth-server/local-server.js.
// Authenticator is the existing Firebase co-owner verifier, not a mock.
// Handler never calls a payment/issuance writer.
const {createDevIntakeLinkRuntime}=require('./tally-payment-intake-link-runtime');
const {createDevIntakeLinkHttpHandler}=require('./tally-payment-intake-link-http');
function createDevIntakeLinkNodeRoute({privateDirectory,authenticatePartnerPayment,partnerSubjectIds,verifyIntakeSubmission}={}){
 if(typeof authenticatePartnerPayment!=='function')throw Error('PARTNER_AUTH_REQUIRED');
 const runtime=createDevIntakeLinkRuntime({
  privateDirectory,authenticate:authenticatePartnerPayment,allowedSubjectIds:partnerSubjectIds,verifyIntakeSubmission
 });
 const handle=createDevIntakeLinkHttpHandler({runtime});
 return async function route(req,res){
  const pathname=new URL(req.url,'http://localhost').pathname;
  if(!['/dev/intake-links/issue','/dev/intake-links/inspect'].includes(pathname))return false;
  const send=(code,body)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(body));};
  if(req.method!=='POST'){send(405,{status:'METHOD_NOT_ALLOWED'});return true;}
  // Requests must originate from loopback; no cross-origin browser requests.
  // Allow only the exact local login page origin; reject all remote origins.
  if(req.headers.origin){
   const allowed=['http://localhost:8787','http://127.0.0.1:8787'];
   if(!allowed.includes(req.headers.origin)||req.headers.host!==new URL(req.headers.origin).host){
    send(403,{status:'ORIGIN_NOT_ALLOWED'});return true;
   }
  }
  const length=Number(req.headers['content-length']);
  if(!Number.isSafeInteger(length)||length<1||length>4096){send(413,{status:'INVALID_BODY_LENGTH'});return true;}
  try{
   let bytes=0;const chunks=[];
   for await(const chunk of req){bytes+=chunk.length;if(bytes>4096)throw Error('BODY_TOO_LARGE');chunks.push(chunk);}
   if(bytes!==length)throw Error('BODY_LENGTH_MISMATCH');
   const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
   const result=await handle({method:req.method,path:pathname,headers:req.headers,body});
   send(result.statusCode,result.body);
  }catch(_){send(400,{status:'BAD_REQUEST'});}
  return true;
 };
}
module.exports={createDevIntakeLinkNodeRoute};
