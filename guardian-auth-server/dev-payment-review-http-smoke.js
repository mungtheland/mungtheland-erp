'use strict';
// Loopback-only, no-credentials, no-write smoke test for DEV review endpoint.
// Runs against an already-started local-server.js on port 8787.
const http=require('node:http');
const HOST='127.0.0.1';
const PORT=8787;
const REQUEST_PATH='/api/dev/payment-review/list';
function request({path=REQUEST_PATH,method='GET',headers={}}={}){
 return new Promise((resolve,reject)=>{
  const req=http.request({
   hostname:HOST,port:PORT,path,method,
   headers:{Host:'localhost:'+PORT,...headers},
   timeout:6000
  },res=>{
   const pieces=[];let bytes=0;
   res.on('data',chunk=>{
    bytes+=chunk.length;
    if(bytes>4096){req.destroy(Error('UNEXPECTED_LARGE_RESPONSE'));return;}
    pieces.push(chunk);
   });
   res.on('end',()=>{
    const text=Buffer.concat(pieces).toString('utf8');
    resolve({status:res.statusCode,body:text,headers:res.headers});
   });
  });
  req.on('timeout',()=>req.destroy(Error('DEV_SERVER_TIMEOUT')));
  req.on('error',reject);req.end();
 });
}
async function main(){
 const checks=[
  ['unauthenticated',{},401],
  ['invalid Firebase ID token',{headers:{Authorization:'Bearer deliberately-invalid-dev-token'}},403],
  ['foreign Origin',{headers:{Origin:'https://untrusted.example'}},403],
  ['forged Host',{headers:{Host:'untrusted.example:8787'}},403],
  ['write method',{method:'POST'},405],
  ['preview: unauthenticated',{path:'/api/dev/payment-confirmation/preview?paymentSubmissionId=2j2Z97L'},401],
  // Invalid Firebase credentials are unauthenticated (401); a valid non-owner is forbidden (403).
  ['preview: invalid Firebase token',{path:'/api/dev/payment-confirmation/preview?paymentSubmissionId=2j2Z97L',headers:{Authorization:'Bearer deliberately-invalid-dev-token'}},401],
  ['preview: foreign Origin',{path:'/api/dev/payment-confirmation/preview?paymentSubmissionId=2j2Z97L',headers:{Origin:'https://untrusted.example'}},403],
  ['preview: forged Host',{path:'/api/dev/payment-confirmation/preview?paymentSubmissionId=2j2Z97L',headers:{Host:'untrusted.example:8787'}},403],
  ['preview: write method',{path:'/api/dev/payment-confirmation/preview?paymentSubmissionId=2j2Z97L',method:'POST'},405],
  ['preview: missing submission ID',{path:'/api/dev/payment-confirmation/preview',headers:{Authorization:'Bearer deliberately-invalid-dev-token'}},400],
  ['ERP/contract: unauthenticated',{path:'/api/dev/erp-contract/readiness?paymentSubmissionId=2j2Z97L'},401],
  ['ERP/contract: invalid Firebase token',{path:'/api/dev/erp-contract/readiness?paymentSubmissionId=2j2Z97L',headers:{Authorization:'Bearer deliberately-invalid-dev-token'}},401],
  ['ERP/contract: foreign Origin',{path:'/api/dev/erp-contract/readiness?paymentSubmissionId=2j2Z97L',headers:{Origin:'https://untrusted.example'}},403],
  ['ERP/contract: forged Host',{path:'/api/dev/erp-contract/readiness?paymentSubmissionId=2j2Z97L',headers:{Host:'untrusted.example:8787'}},403],
  ['ERP/contract: write method',{path:'/api/dev/erp-contract/readiness?paymentSubmissionId=2j2Z97L',method:'POST'},405],
  ['ERP/contract: missing submission ID',{path:'/api/dev/erp-contract/readiness'},400]
 ];
 for(const [name,options,expected] of checks){
  const r=await request(options);
  if(r.status!==expected)throw Error('DEV_HTTP_CHECK_FAILED '+name+' expected='+expected+' actual='+r.status);
  if(r.headers['cache-control']!=='no-store')throw Error('DEV_HTTP_CACHE_POLICY_FAILED '+name);
  if(/intakeLinkToken|tokenHash|privateDirectory|paymentEligible"\s*:\s*true/.test(r.body))
   throw Error('DEV_HTTP_RESPONSE_LEAK_DETECTED '+name);
  process.stdout.write('PASS '+name+': HTTP '+r.status+'\n');
 }
 process.stdout.write('DEV_PAYMENT_REVIEW_HTTP_SMOKE_PASS 17 checks; no writes\n');
}
if(require.main===module)main().catch(err=>{
 const message=String(err?.message||'DEV_HTTP_SMOKE_FAILED');
 process.stderr.write('DEV_PAYMENT_REVIEW_HTTP_SMOKE_FAILED '+message.replace(/[\r\n]/g,' ')+'\n');
 process.exitCode=1;
});
module.exports={request,main};
