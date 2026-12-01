'use strict';
// ONE-SHOT DEV-only test evidence validation. Local RAM only.
// Does not log or store signed URLs, names, answer text, image bytes, SHA
// digests or token. No external storage, operational writes or PDF creation.
const https=require('node:https');
const {API_PATH}=require('./dev-tally-rest-submission-ids-readonly');
const {secureTallyFileUrl,MAX_IMAGE_BYTES,
 checkDevSignatureImageBytes}=require('./dev-tally-signature-image-readonly');
function getApi({method,hostname,path,headers}){
 if(method!=='GET'||hostname!=='api.tally.so'||path!==API_PATH)
  return Promise.reject(Error('DEV_ONLY_FIXED_API_GET'));
 return requestText({
  method:'GET',host:'api.tally.so',path:API_PATH,
  headers,limit:4*1024*1024
 });
}
function requestText({method,host,path,headers,limit}){
 return new Promise((resolve,reject)=>{
  const req=https.request({
   protocol:'https:',hostname:host,port:443,path,
   method,headers,timeout:15000
  },res=>{
   if(res.statusCode!==200){
    res.resume();resolve({statusCode:res.statusCode,body:''});
    return;
   }
   const chunks=[];let sum=0;
   res.on('data',part=>{
    sum+=part.length;
    if(sum>limit)req.destroy(Error('DEV_RESPONSE_LIMIT'));
    else chunks.push(part);
   });
   res.on('end',()=>resolve({
    statusCode:res.statusCode,
    body:Buffer.concat(chunks).toString('utf8')
   }));
   res.on('error',()=>reject(Error('DEV_RESPONSE_ERROR')));
  });
  req.on('timeout',()=>req.destroy(Error('DEV_REQUEST_TIMEOUT')));
  req.on('error',()=>reject(Error('DEV_REQUEST_FAILED')));
  req.end();
 });
}
function getImage({method,url,maxBytes,expectedHost}){
 if(method!=='GET'||!secureTallyFileUrl(url)||
    expectedHost!=='storage.tally.so'||maxBytes!==MAX_IMAGE_BYTES)
  return Promise.reject(Error('DEV_UNTRUSTED_SIGNATURE_SOURCE'));
 return new Promise((resolve,reject)=>{
  const u=new URL(url);
  if(u.protocol!=='https:'||u.hostname!=='storage.tally.so')
   return reject(Error('DEV_UNTRUSTED_SIGNATURE_SOURCE'));
  const req=https.request({
   protocol:'https:',hostname:'storage.tally.so',port:443,
   path:u.pathname+u.search,method:'GET',
   headers:{Accept:'image/png,image/jpeg,image/webp'},
   timeout:15000
  },res=>{
   if(res.statusCode!==200){
    res.resume();resolve({statusCode:res.statusCode,body:null});
    return;
   }
   const chunks=[];let sum=0;
   res.on('data',part=>{
    sum+=part.length;
    if(sum>MAX_IMAGE_BYTES)req.destroy(Error('DEV_SIGNATURE_SIZE_LIMIT'));
    else chunks.push(part);
   });
   res.on('end',()=>resolve({
    statusCode:res.statusCode,body:Buffer.concat(chunks)
   }));
   res.on('error',()=>reject(Error('DEV_SIGNATURE_HTTP_BODY_ERROR')));
  });
  req.on('timeout',()=>req.destroy(Error('DEV_SIGNATURE_TIMEOUT')));
  req.on('error',()=>reject(Error('DEV_SIGNATURE_READ_FAILED')));
  req.end();
 });
}
async function main(){
 if(process.argv.length!==2)throw Error('DEV_SIGNATURE_ARGS_NOT_ALLOWED');
 const result=await checkDevSignatureImageBytes({
  getApi,getImage,apiKey:process.env.MD_DEV_TALLY_API_KEY
 });
 if(result.sourceFormId!=='OQGrdk'||result.readOnly!==true||
    result.writes!==0||result.contractSignedVerified!==false||
    result.paymentEligible!==false||result.passIssuable!==false)
  throw Error('DEV_SIGNATURE_RESULT_UNSAFE');
 process.stdout.write(JSON.stringify(result)+'\n');
 process.stdout.write('DEV_SIGNATURE_IMAGE_INSPECTION_READONLY; no files written\n');
 if(result.signatureFileBytesReadable!==true)process.exitCode=2;
}
if(require.main===module)main().catch(_=>{
 process.stderr.write('DEV_SIGNATURE_IMAGE_INSPECTION_UNAVAILABLE; no files written\n');
 process.exitCode=1;
});
module.exports={main,getApi,getImage};
