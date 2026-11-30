'use strict';
// DEV-only HTTP request handler. Wire to an existing trusted server; never deploy standalone.
// Caller supplies verified auth token from Authorization header; no credentials in query strings.
// JSON request body must be parsed by the hosting server with a strict size limit.
const ID=/^[A-Za-z0-9._:-]{1,160}$/;
const TOKEN=/^[A-Za-z0-9_-]{22,128}$/;
function createDevIntakeLinkHttpHandler({runtime}={}){
 if(!runtime||typeof runtime.issue!=='function'||typeof runtime.inspect!=='function')
  throw Error('DEV_LINK_RUNTIME_REQUIRED');
 return async function handle({method,path,headers={},body={}}={}){
  const response=(statusCode,payload)=>({statusCode,headers:{'cache-control':'no-store','content-type':'application/json'},body:payload});
  if(path!=='/dev/intake-links/issue'&&path!=='/dev/intake-links/inspect')return response(404,{status:'NOT_FOUND'});
  if(method!=='POST')return response(405,{status:'METHOD_NOT_ALLOWED'});
  const auth=headers.authorization||headers.Authorization;
  if(typeof auth!=='string'||!/^Bearer [^\s]{1,4096}$/.test(auth))
   return response(401,{status:'UNAUTHORIZED'});
  if(!body||typeof body!=='object'||Array.isArray(body))return response(400,{status:'BAD_REQUEST'});
  const idToken=auth.slice(7);
  try{
   if(path==='/dev/intake-links/issue'){
    if(!ID.test(body.intakeSubmissionId||''))return response(400,{status:'BAD_REQUEST'});
    const result=await runtime.issue({intakeSubmissionId:body.intakeSubmissionId,idToken});
    return response(result.status==='LINK_TOKEN_ISSUED'?201:403,result);
   }
   if(!TOKEN.test(body.token||''))return response(400,{status:'BAD_REQUEST'});
   const result=await runtime.inspect({token:body.token,idToken});
   return response(result.status==='INTAKE_REFERENCE_FOUND'?200:403,result);
  }catch(_){return response(503,{status:'NEEDS_REVIEW',reason:'DEV_LINK_UNAVAILABLE',paymentEligible:false});}
 };
}
module.exports={createDevIntakeLinkHttpHandler};
