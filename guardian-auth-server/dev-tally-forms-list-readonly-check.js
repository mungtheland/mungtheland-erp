'use strict';
// One-shot GET /forms metadata-only diagnostic for 404 from GET /questions.
// Never prints API key, response JSON, unrelated form names or client records.
const https=require('node:https');
const {PATH,inspectAccessibleForms}=require('./dev-tally-forms-list-readonly');
function safeGet({method,hostname,path,headers}){
 if(method!=='GET'||hostname!=='api.tally.so'||path!==PATH)
  return Promise.reject(Error('DEV_FIXED_FORMS_GET_ONLY'));
 return new Promise((resolve,reject)=>{
  const req=https.request({
   protocol:'https:',hostname:'api.tally.so',port:443,
   path:PATH,method:'GET',headers,timeout:12000
  },response=>{
   if(response.statusCode!==200){
    response.resume();resolve({statusCode:response.statusCode,body:''});
    return;
   }
   let count=0;const parts=[];
   response.on('data',chunk=>{
    count+=chunk.length;
    if(count>2*1024*1024){
     req.destroy(Error('DEV_FORM_LIST_MAX_BYTES'));
     return;
    }
    parts.push(chunk);
   });
   response.on('end',()=>resolve({
    statusCode:response.statusCode,
    body:Buffer.concat(parts).toString('utf8')
   }));
   response.on('error',()=>reject(Error('DEV_FORM_LIST_HTTP_BODY_ERROR')));
  });
  req.on('timeout',()=>req.destroy(Error('DEV_FORM_LIST_TIMEOUT')));
  req.on('error',()=>reject(Error('DEV_FORM_LIST_NETWORK_ERROR')));
  req.end();
 });
}
async function main(){
 if(process.argv.length!==2)throw Error('DEV_LIST_ARGS_NOT_ALLOWED');
 const r=await inspectAccessibleForms({
  get:safeGet,apiKey:process.env.MD_DEV_TALLY_API_KEY
 });
 if(r.environment!=='DEV'||r.readOnly!==true||r.writes!==0||
    r.authorizedToUseDiscoveredId!==false||
    r.passIssuable!==false||r.deploymentAllowed!==false)
  throw Error('DEV_LIST_RESULT_UNSAFE');
 process.stdout.write(JSON.stringify(r)+'\n');
 process.stdout.write('DEV_FORM_LIST_DIAGNOSTIC_ONLY; no edits; no secret printed\n');
 if(!r.formsListReadOnlyObserved||r.hasMore===true)process.exitCode=2;
}
if(require.main===module)main().catch(_=>{
 process.stderr.write('DEV_FORM_LIST_DIAGNOSTIC_UNAVAILABLE; no edits\n');
 process.exitCode=1;
});
module.exports={main,safeGet};
