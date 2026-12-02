'use strict';
// One fixed authenticated Tally API GET for TEST ONLY clone 2jNe8j.
// Never POST/PATCH/DELETE; do not print values, PII, URLs, IDs or API key.
const https=require('node:https');
const {API_PATH,inspectTestCloneWithGet}=
 require('./dev-tally-test-only-clone-readonly');
function fixedGet({method,hostname,path,headers}={}){
 if(method!=='GET'||hostname!=='api.tally.so'||path!==API_PATH)
  return Promise.reject(Error('TEST_CLONE_FIXED_READ_ONLY_PATH_REQUIRED'));
 return new Promise((resolve,reject)=>{
  const req=https.request({
   protocol:'https:',hostname:'api.tally.so',port:443,
   method:'GET',path:API_PATH,headers,timeout:12000
  },res=>{
   if(res.statusCode!==200){
    res.resume();resolve({statusCode:res.statusCode,body:''});return;
   }
   let size=0;const chunks=[];
   res.on('data',chunk=>{
    size+=chunk.length;
    if(size>1024*1024)
     req.destroy(Error('TEST_CLONE_MAX_RESPONSE_SIZE_EXCEEDED'));
    else chunks.push(chunk);
   });
   res.on('end',()=>resolve({
    statusCode:res.statusCode,body:Buffer.concat(chunks).toString('utf8')
   }));
   res.on('error',()=>reject(Error('TEST_CLONE_RESPONSE_UNAVAILABLE')));
  });
  req.on('timeout',()=>req.destroy(Error('TEST_CLONE_READ_TIMEOUT')));
  req.on('error',()=>reject(Error('TEST_CLONE_NETWORK_UNAVAILABLE')));
  req.end();
 });
}
async function main(){
 if(process.argv.length!==2)throw Error('TEST_CLONE_ARGUMENTS_NOT_ALLOWED');
 const result=await inspectTestCloneWithGet({
  get:fixedGet,apiKey:process.env.MD_DEV_TALLY_API_KEY
 });
 if(result.sourceFormId!=='2jNe8j'||result.environment!=='DEV_TEST_ONLY'||
    result.readOnly!==true||result.writes!==0||
    result.productionFormUntouched!==true||
    result.contractSignedVerified!==false||
    result.paymentEligible!==false||result.passIssuable!==false||
    result.tokenIssuable!==false)
  throw Error('TEST_CLONE_RESULT_UNSAFE');
 process.stdout.write(JSON.stringify(result)+'\n');
 process.stdout.write('TEST_ONLY_CLONE_READ_ONLY_DIAGNOSTIC; no source values emitted\n');
 if(result.cloneOneCompletedSubmissionApiVerified!==true)process.exitCode=2;
}
if(require.main===module)main().catch(_=>{
 process.stderr.write('TEST_ONLY_CLONE_READ_ONLY_CHECK_FAILED; no source values emitted\n');
 process.exitCode=1;
});
module.exports={main,fixedGet};
