'use strict';
// One-shot current DEV form GET, prints ONLY non-sensitive metadata and
// SHA-256 over current form blocks, not payload text or any respondent data.
// Never writes schema or user responses to local disk.
const https=require('node:https');
const {API_PATH,inspectDevCurrentFormWithGet}=
 require('./dev-tally-current-terms-block-digest');
function fixedGet({method,hostname,path,headers}){
 if(method!=='GET'||hostname!=='api.tally.so'||path!==API_PATH)
  return Promise.reject(Error('DEV_CURRENT_FORM_GET_ONLY'));
 return new Promise((resolve,reject)=>{
  const req=https.request({
   protocol:'https:',hostname:'api.tally.so',port:443,
   method:'GET',path:API_PATH,headers,timeout:15000
  },res=>{
   if(res.statusCode!==200){
    res.resume();resolve({statusCode:res.statusCode,body:''});
    return;
   }
   const parts=[];let sum=0;
   res.on('data',part=>{
    sum+=part.length;
    if(sum>8*1024*1024)
     req.destroy(Error('DEV_FORM_BODY_TOO_LARGE'));
    else parts.push(part);
   });
   res.on('end',()=>resolve({
    statusCode:res.statusCode,
    body:Buffer.concat(parts).toString('utf8')
   }));
   res.on('error',()=>reject(Error('DEV_FORM_READ_UNAVAILABLE')));
  });
  req.on('timeout',()=>req.destroy(Error('DEV_FORM_TIMEOUT')));
  req.on('error',()=>reject(Error('DEV_FORM_REQUEST_ERROR')));
  req.end();
 });
}
async function main(){
 if(process.argv.length!==2)throw Error('DEV_FORM_EXTRA_ARGS_REJECTED');
 const result=await inspectDevCurrentFormWithGet({
  get:fixedGet,apiKey:process.env.MD_DEV_TALLY_API_KEY
 });
 if(result.readOnly!==true||result.writes!==0||
    result.environment!=='DEV'||result.sourceFormId!=='OQGrdk'||
    result.displayedTermsAtSubmissionVerified!==false||
    result.contractSignedVerified!==false||
    result.passIssuable!==false||result.deploymentAllowed!==false)
  throw Error('DEV_CURRENT_FORM_UNSAFE_RESULT');
 process.stdout.write(JSON.stringify(result)+'\n');
 process.stdout.write('DEV_CURRENT_TERMS_BLOCK_DIGEST_ONLY; no form changes or file writes\n');
 if(result.currentFormBlocksDigestObserved!==true)process.exitCode=2;
}
if(require.main===module)main().catch(_=>{
 process.stderr.write('DEV_CURRENT_TERMS_GET_UNAVAILABLE; no changes\n');
 process.exitCode=1;
});
module.exports={main,fixedGet};
