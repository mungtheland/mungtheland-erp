'use strict';
// One-shot 2-GET, read-only, test-form-bound evidence comparison.
// No response bodies, submission IDs, references, names or API keys in output.
const https=require('node:https');
const {PATHS,inspectTestPairWithGet}=
 require('./dev-tally-test-only-pair-readonly');
async function strictGet({method,hostname,path,headers}={}){
 if(method!=='GET'||hostname!=='api.tally.so'||!PATHS.includes(path))
  throw Error('TEST_PAIR_READ_ONLY_ALLOWLIST_DENIED');
 return new Promise((resolve,reject)=>{
  const req=https.request({
   protocol:'https:',hostname:'api.tally.so',port:443,
   method:'GET',path,headers,timeout:12000
  },res=>{
   if(res.statusCode!==200){
    res.resume();resolve({statusCode:res.statusCode,body:''});return;
   }
   const parts=[];let size=0;
   res.on('data',chunk=>{
    size+=chunk.length;
    if(size>2*1024*1024)req.destroy(Error('TEST_PAIR_RESPONSE_LIMIT'));
    else parts.push(chunk);
   });
   res.on('end',()=>resolve({
    statusCode:res.statusCode,body:Buffer.concat(parts).toString('utf8')
   }));
   res.on('error',()=>reject(Error('TEST_PAIR_RESPONSE_UNAVAILABLE')));
  });
  req.on('timeout',()=>req.destroy(Error('TEST_PAIR_TIMEOUT')));
  req.on('error',()=>reject(Error('TEST_PAIR_NETWORK_UNAVAILABLE')));
  req.end();
 });
}
async function main(){
 if(process.argv.length!==2)throw Error('TEST_PAIR_CLI_ARGS_NOT_ALLOWED');
 const result=await inspectTestPairWithGet({
  get:strictGet,apiKey:process.env.MD_DEV_TALLY_API_KEY
 });
 if(result.environment!=='DEV_TEST_ONLY'||result.readOnly!==true||
   result.writes!==0||result.noRawSubmissionIdsOrAnswersReturned!==true||
   result.referenceWasIssuedByServerVerified!==false||
   result.referenceTamperProof!==false||result.referenceReplayProtected!==false||
   result.paymentEligible!==false||result.passIssuable!==false||
   result.deploymentAllowed!==false)
  throw Error('TEST_PAIR_RESULT_INSECURE');
 process.stdout.write(JSON.stringify(result)+'\n');
 process.stdout.write('TEST_ONLY_TALLY_PAIR_READ_ONLY; no source data or token emitted\n');
 if(result.tallySourceReferenceMatched!==true)process.exitCode=2;
}
if(require.main===module)main().catch(_=>{
 process.stderr.write('TEST_ONLY_TALLY_PAIR_READ_ONLY_FAILED; no source values emitted\n');
 process.exitCode=1;
});
module.exports={main,strictGet};
