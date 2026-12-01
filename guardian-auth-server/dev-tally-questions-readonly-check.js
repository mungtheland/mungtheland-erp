'use strict';
// Local optional one-shot GET of current DEV Tally question IDs.
// Does not fetch submissions/signatures, print API key, or save local data.
const https=require('node:https');
const {PATH,FORM_ID,inspectDevQuestionsWithGet}=
 require('./dev-tally-questions-readonly');
const {assessDevCurrentQuestionPins}=
 require('./dev-tally-current-question-pins');
async function fixedGet({method,hostname,path,headers}){
 if(method!=='GET'||hostname!=='api.tally.so'||path!==PATH)
  throw Error('DEV_QUESTIONS_FIXED_GET_REQUIRED');
 return new Promise((resolve,reject)=>{
  const req=https.request({
   protocol:'https:',hostname:'api.tally.so',port:443,
   method:'GET',path:PATH,headers,timeout:12000
  },response=>{
   if(response.statusCode!==200){
    response.resume();
    resolve({statusCode:response.statusCode,body:''});
    return;
   }
   const chunks=[];let size=0;
   response.on('data',chunk=>{
    size+=chunk.length;
    if(size>2*1024*1024)req.destroy(Error('DEV_QUESTIONS_TOO_LARGE'));
    else chunks.push(chunk);
   });
   response.on('end',()=>resolve({
    statusCode:response.statusCode,
    body:Buffer.concat(chunks).toString('utf8')
   }));
   response.on('error',()=>reject(Error('DEV_QUESTIONS_RESPONSE_ERROR')));
  });
  req.on('timeout',()=>req.destroy(Error('DEV_QUESTIONS_TIMEOUT')));
  req.on('error',()=>reject(Error('DEV_QUESTIONS_NETWORK_ERROR')));
  req.end();
 });
}
async function main(){
 if(process.argv.length!==2)throw Error('DEV_QUESTIONS_ARGS_NOT_ALLOWED');
 const result=await inspectDevQuestionsWithGet({
  get:fixedGet,apiKey:process.env.MD_DEV_TALLY_API_KEY
 });
 if(result.sourceFormId!==FORM_ID||result.readOnly!==true||
    result.writes!==0||result.deploymentAllowed!==false||
    result.paymentEligible!==false||result.passIssuable!==false)
  throw Error('DEV_QUESTIONS_UNSAFE_RESULT');
 // A current-form schema check only: never approves a past signed contract.
 const pins=assessDevCurrentQuestionPins(result);
 if(pins.readOnly!==true||pins.writes!==0||
    pins.webhookFieldsMapped!==false||
    pins.contractSignedVerified!==false||pins.passIssuable!==false)
  throw Error('DEV_QUESTIONS_PIN_RESULT_UNSAFE');
 process.stdout.write(JSON.stringify(result)+'\n');
 process.stdout.write(JSON.stringify(pins)+'\n');
 process.stdout.write('DEV_QUESTIONS_HTTP_DIAGNOSTIC_COMPLETE; no writes; no key printed\n');
 if(!result.questionCatalogObserved||!pins.currentQuestionPinsMatch)
  process.exitCode=2;
}
if(require.main===module)main().catch(()=>{
 process.stderr.write('DEV_QUESTIONS_GET_FAILED; no writes\n');
 process.exitCode=1;
});
module.exports={main,fixedGet};
