'use strict';
// DEV loopback-only HTTP denial smoke. NEVER creates a token, never submits
// to Tally, and never needs a Firebase ID token or Google credentials.
// A live authenticated co-owner check is available in /dev/payment-review UI.
const http=require('node:http');
const {randomBytes}=require('node:crypto');
const base=process.env.MD_DEV_LINK_BASE_URL||'http://127.0.0.1:8787';
if(!/^http:\/\/127\.0\.0\.1:\d{2,5}$/.test(base))
 throw Error('LOOPBACK_ONLY');
const parsed=new URL(base);
const HOST='127.0.0.1',PORT=Number(parsed.port);
if(!Number.isInteger(PORT)||PORT<1024||PORT>65535)
 throw Error('LOOPBACK_PORT_INVALID');
function request({path,method='GET',headers={},body}){
 const payload=body===undefined?'':JSON.stringify(body);
 return new Promise((resolve,reject)=>{
  const req=http.request({
   hostname:HOST,port:PORT,path,method,timeout:7000,
   headers:{Host:'localhost:'+PORT,
    ...(body===undefined?{}:{'Content-Type':'application/json',
      'Content-Length':Buffer.byteLength(payload)}),...headers}
  },res=>{
   let size=0;const chunks=[];
   res.on('data',part=>{
    size+=part.length;
    if(size>4096){req.destroy(Error('RESPONSE_TOO_LARGE'));return;}
    chunks.push(part);
   });
   res.on('end',()=>{
    let body;
    try{body=JSON.parse(Buffer.concat(chunks).toString('utf8'));}
    catch(_){body=null;}
    resolve({status:res.statusCode,body,headers:res.headers});
   });
  });
  req.on('timeout',()=>req.destroy(Error('DEV_SERVER_TIMEOUT')));
  req.on('error',reject);
  req.end(payload);
 });
}
async function main(){
 const token=randomBytes(32).toString('base64url');
 const checks=[
  ['auth without Firebase token',
   {path:'/api/dev/partner-payment/auth-check'},401],
  ['inspect without authentication',
   {path:'/dev/intake-links/inspect',method:'POST',body:{token}},401],
  ['inspect with deliberately invalid authentication',
   {path:'/dev/intake-links/inspect',method:'POST',
    headers:{Authorization:'Bearer invalid-dev-test-token'},body:{token}},403],
  ['issue without authentication blocked',
   {path:'/dev/intake-links/issue',method:'POST',
    body:{intakeSubmissionId:'DEV-READONLY-SMOKE-INVALID'}},401],
  ['issue GET is not allowed',
   {path:'/dev/intake-links/issue',method:'GET'},405],
  ['foreign-origin inspect is denied',
   {path:'/dev/intake-links/inspect',method:'POST',
    headers:{Origin:'https://untrusted.example'},body:{token}},403]
 ];
 for(const [name,options,expected] of checks){
  const r=await request(options);
  if(r.status!==expected)throw Error('DEV_READONLY_HTTP_CHECK_FAILED');
  if(r.headers['cache-control']!=='no-store')
   throw Error('DEV_CACHE_POLICY_NOT_VERIFIED');
  if(r.body?.paymentEligible===true||r.body?.passIssuable===true||
     r.body?.writes>0||r.body?.token)
   throw Error('DEV_RESPONSE_NOT_READ_ONLY');
  process.stdout.write('PASS: '+name+'\n');
 }
 process.stdout.write('DEV_INTAKE_LINK_READONLY_HTTP_SMOKE_PASS 6 checks; writes 0\n');
}
if(require.main===module)main().catch(()=>{
 process.stderr.write('DEV_INTAKE_LINK_READONLY_HTTP_SMOKE_FAILED; inspect local server configuration\n');
 process.exitCode=1;
});
module.exports={main,request};
