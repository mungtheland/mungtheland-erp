'use strict';
// Optional one-shot authenticated REST GET of completed DEV submissions from
// 2026-11-29 KST; in-memory check of questionId presence only.
// Never outputs answers, names, private submission IDs, signature urls,
// API key or full response JSON. Never downloads or persists any file.
const https=require('node:https');
const {API_PATH,inspectDevRestSubmissionsWithGet}=
 require('./dev-tally-rest-submission-ids-readonly');
function fixedGet({method,hostname,path,headers}){
 if(method!=='GET'||hostname!=='api.tally.so'||path!==API_PATH)
  return Promise.reject(Error('DEV_REST_SUBMISSIONS_FIXED_GET_ONLY'));
 return new Promise((resolve,reject)=>{
  const req=https.request({
   protocol:'https:',hostname:'api.tally.so',port:443,
   method:'GET',path:API_PATH,headers,timeout:12000
  },res=>{
   if(res.statusCode!==200){
    res.resume();resolve({statusCode:res.statusCode,body:''});
    return;
   }
   let size=0;const chunks=[];
   res.on('data',part=>{
    size+=part.length;
    if(size>4*1024*1024)req.destroy(Error('DEV_REST_SUBMISSION_SIZE_LIMIT'));
    else chunks.push(part);
   });
   res.on('end',()=>resolve({
    statusCode:res.statusCode,
    body:Buffer.concat(chunks).toString('utf8')
   }));
   res.on('error',()=>reject(Error('DEV_REST_SUBMISSIONS_HTTP_BODY_ERROR')));
  });
  req.on('timeout',()=>req.destroy(Error('DEV_REST_SUBMISSIONS_TIMEOUT')));
  req.on('error',()=>reject(Error('DEV_REST_SUBMISSIONS_NETWORK_ERROR')));
  req.end();
 });
}
async function main(){
 if(process.argv.length!==2)throw Error('DEV_REST_SUBMISSIONS_ARGS_NOT_ALLOWED');
 const r=await inspectDevRestSubmissionsWithGet({
  get:fixedGet,apiKey:process.env.MD_DEV_TALLY_API_KEY
 });
 if(r.readOnly!==true||r.writes!==0||r.environment!=='DEV'||
    r.sourceFormId!=='OQGrdk'||r.contractSignedVerified!==false||
    r.paymentEligible!==false||r.passIssuable!==false)
  throw Error('DEV_REST_SUBMISSIONS_RESULT_UNSAFE');
 process.stdout.write(JSON.stringify(r)+'\n');
 process.stdout.write('DEV_REST_SUBMISSION_IDS_DIAGNOSTIC_ONLY; no values printed\n');
 if(!r.restSubmissionQuestionIdsMatched)process.exitCode=2;
}
if(require.main===module)main().catch(_=>{
 process.stderr.write('DEV_REST_SUBMISSION_IDS_GET_FAILED; no values printed\n');
 process.exitCode=1;
});
module.exports={main,fixedGet};
