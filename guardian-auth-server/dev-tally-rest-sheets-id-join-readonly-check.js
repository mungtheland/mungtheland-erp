'use strict';
// One-shot local test-only join. PowerShell pipes clipboard column A2:A13
// into stdin; no clipboard data, API key, response names/URLs or IDs stored.
// No writes, no CDN/other hosts, no PDFs, no operational approval.
const https=require('node:https');
const {API_PATH}=require('./dev-tally-rest-submission-ids-readonly');
const {compareWithApi}=require('./dev-tally-rest-sheets-id-join-readonly');
function readStdin(){
 return new Promise(resolve=>{
  process.stdin.setEncoding('utf8');
  let text='',tooLong=false;
  process.stdin.on('data',part=>{
   if(tooLong)return;
   text+=part;
   if(text.length>8192){tooLong=true;text='';}
  });
  process.stdin.on('end',()=>resolve(tooLong?null:text));
  process.stdin.on('error',()=>resolve(null));
 });
}
function fixedGet({method,hostname,path,headers}){
 if(method!=='GET'||hostname!=='api.tally.so'||path!==API_PATH)
  return Promise.reject(Error('DEV_REST_ONLY_FIXED_GET'));
 return new Promise((resolve,reject)=>{
  const req=https.request({
   protocol:'https:',hostname:'api.tally.so',port:443,
   path:API_PATH,method:'GET',headers,timeout:12000
  },res=>{
   if(res.statusCode!==200){
    res.resume();resolve({statusCode:res.statusCode,body:''});
    return;
   }
   let sum=0;const chunks=[];
   res.on('data',c=>{
    sum+=c.length;
    if(sum>4*1024*1024)req.destroy(Error('DEV_API_BODY_OVERSIZED'));
    else chunks.push(c);
   });
   res.on('end',()=>resolve({
    statusCode:res.statusCode,body:Buffer.concat(chunks).toString('utf8')
   }));
   res.on('error',()=>reject(Error('DEV_API_BODY_UNAVAILABLE')));
  });
  req.on('timeout',()=>req.destroy(Error('DEV_API_TIMEOUT')));
  req.on('error',()=>reject(Error('DEV_API_NETWORK_ERROR')));
  req.end();
 });
}
async function main(){
 if(process.argv.length!==2)throw Error('DEV_ARGS_DENIED');
 const clipboardText=await readStdin();
 const r=await compareWithApi({
  clipboardText,get:fixedGet,apiKey:process.env.MD_DEV_TALLY_API_KEY
 });
 if(r.readOnly!==true||r.writes!==0||
    r.sheetSourceAuthenticated!==false||
    r.contractSignedVerified!==false||
    r.passIssuable!==false||r.deploymentAllowed!==false)
  throw Error('DEV_ID_JOIN_UNSAFE_RESULT');
 process.stdout.write(JSON.stringify(r)+'\n');
 process.stdout.write('DEV_REST_SHEET_ID_SET_READONLY; no IDs or files written\n');
 if(r.submittedIdSetsEqual!==true)process.exitCode=2;
}
if(require.main===module)main().catch(_=>{
 process.stderr.write('DEV_REST_SHEET_ID_SET_UNAVAILABLE; no IDs written\n');
 process.exitCode=1;
});
module.exports={main,readStdin,fixedGet};
