'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const path=require('node:path');
const {spawn}=require('node:child_process');
async function withLocalServer(run,{inspectStatus=403}={}){
 const requests=[];
 const server=http.createServer(async(req,res)=>{
  let body='';for await(const ch of req)body+=ch.toString();
  requests.push({method:req.method,path:req.url,origin:req.headers.origin||null,
   hasBearer:!!req.headers.authorization});
  const code=req.url==='/api/dev/partner-payment/auth-check'?401:
   req.url==='/dev/intake-links/issue'?
    req.method==='GET'?405:401:
   req.url==='/dev/intake-links/inspect'?
    req.headers.origin?403:
    req.headers.authorization?inspectStatus:401:404;
  res.writeHead(code,{'Content-Type':'application/json',
   'Cache-Control':'no-store'});
  res.end(JSON.stringify({status:'NEEDS_REVIEW',paymentEligible:false,writes:0}));
 });
 await new Promise((resolve,reject)=>{
  server.once('error',reject);server.listen(0,'127.0.0.1',resolve);
 });
 try{await run({port:server.address().port,requests});}
 finally{await new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()));}
}
async function subprocess(port){
 const file=path.join(__dirname,'dev-intake-link-smoke.js');
 return new Promise((resolve,reject)=>{
  const child=spawn(process.execPath,[file],{
   cwd:__dirname,env:{...process.env,
    MD_DEV_LINK_BASE_URL:'http://127.0.0.1:'+port},windowsHide:true
  });
  let stdout='',stderr='';
  child.stdout.on('data',x=>stdout+=x.toString());
  child.stderr.on('data',x=>stderr+=x.toString());
  child.on('error',reject);
  child.on('close',code=>resolve({code,stdout,stderr}));
 });
}
test('CLI smoke performs six unauthenticated/negative read-only checks only',async()=>{
 await withLocalServer(async({port,requests})=>{
  const result=await subprocess(port);
  assert.equal(result.code,0,result.stderr);
  assert.match(result.stdout,/DEV_INTAKE_LINK_READONLY_HTTP_SMOKE_PASS 6 checks/);
  assert.equal(requests.length,6);
  assert.ok(requests.every(r=>
   r.path==='/api/dev/partner-payment/auth-check'||
   r.path==='/dev/intake-links/inspect'||
   r.path==='/dev/intake-links/issue'));
  const issues=requests.filter(x=>x.path==='/dev/intake-links/issue');
  assert.equal(issues.length,2);
  assert.ok(issues.every(x=>x.hasBearer===false));
  assert.equal(requests.filter(x=>x.path==='/dev/intake-links/inspect').length,3);
  assert.equal(result.stdout.includes('Bearer'),false);
 });
});
test('unexpected successful inspect result fails closed without response details',async()=>{
 await withLocalServer(async({port,requests})=>{
  const result=await subprocess(port);
  assert.equal(result.code,1);
  assert.match(result.stderr,/DEV_INTAKE_LINK_READONLY_HTTP_SMOKE_FAILED/);
  assert.doesNotMatch(result.stderr,/token=|Bearer |accessToken|SECRET/);
  assert.ok(requests.every(r=>!(r.method==='POST'&&
   r.path==='/dev/intake-links/issue'&&r.hasBearer)));
 },{inspectStatus:200});
});
