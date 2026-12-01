'use strict';
// Optional one-shot direct Tally FREE API GET of a single DEV FORM definition.
// Reads no submission rows, no signatures and no customer records.
// No file writes, GitHub writes, Cloud Run, IAM change or Tally edits.
const https=require('node:https');
const {inspectDevFormWithReadOnlyGet,API_PATH,FORM_ID}=
 require('./dev-tally-form-metadata-readonly');
function fixedHttpsGet({method,hostname,path,headers}){
 if(method!=='GET'||hostname!=='api.tally.so'||path!==API_PATH)
  return Promise.reject(Error('DEV_READONLY_FIXED_GET_ONLY'));
 return new Promise((resolve,reject)=>{
  const req=https.request({
   protocol:'https:',hostname:'api.tally.so',port:443,path:API_PATH,
   method:'GET',headers,
   timeout:12000
  },res=>{
   if(res.statusCode!==200){
    res.resume();
    resolve({statusCode:res.statusCode,body:''});
    return;
   }
   let count=0,buffers=[];
   res.on('data',part=>{
    count+=part.length;
    if(count>2*1024*1024){
     req.destroy(Error('DEV_FORM_API_RESPONSE_LIMIT'));
     return;
    }
    buffers.push(part);
   });
   res.on('end',()=>resolve({
    statusCode:res.statusCode,
    body:Buffer.concat(buffers).toString('utf8')
   }));
   res.on('error',()=>reject(Error('DEV_FORM_API_RESPONSE_ERROR')));
  });
  req.on('timeout',()=>req.destroy(Error('DEV_FORM_API_TIMEOUT')));
  req.on('error',()=>reject(Error('DEV_FORM_API_UNAVAILABLE')));
  req.end();
 });
}
async function main(){
 if(process.argv.length!==2)
  throw Error('DEV_FORM_GET_ARGUMENTS_NOT_ALLOWED');
 const result=await inspectDevFormWithReadOnlyGet({
  get:fixedHttpsGet,
  apiKey:process.env.MD_DEV_TALLY_API_KEY
 });
 if(result.environment!=='DEV'||result.sourceFormId!==FORM_ID||
    result.readOnly!==true||result.writes!==0||
    result.contractSignedVerified!==false||
    result.passIssuable!==false||result.deploymentAllowed!==false)
  throw Error('DEV_FORM_READONLY_RESULT_UNSAFE');
 process.stdout.write(JSON.stringify(result)+'\n');
 process.stdout.write('DEV_TALLY_FORM_GET_READONLY_COMPLETE; no writes; no secrets printed\n');
 if(result.currentFormSchemaObserved!==true)process.exitCode=2;
}
if(require.main===module)main().catch(_=>{
 process.stderr.write('DEV_TALLY_FORM_GET_READONLY_UNAVAILABLE; no writes\n');
 process.exitCode=1;
});
module.exports={main,fixedHttpsGet};
