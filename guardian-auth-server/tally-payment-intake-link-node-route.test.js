'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {Readable}=require('node:stream');
const {createDevIntakeLinkNodeRoute}=require('./tally-payment-intake-link-node-route');
const token='abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG';
async function fixture(){
 const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'mung-link-http-'));
 await fs.chmod(directory,0o700);
 const route=createDevIntakeLinkNodeRoute({
  privateDirectory:directory,partnerSubjectIds:['owner-a','owner-b'],
  verifyIntakeSubmission:async id=>id==='intake-1',
  authenticatePartnerPayment:async idToken=>idToken==='valid'?
   {verified:true,status:'active',role:'co-owner',subjectId:'owner-a'}:null
 });
 async function send({url='/dev/intake-links/issue',body={intakeSubmissionId:'intake-1'},auth='valid',origin,method='POST'}={}){
  const raw=JSON.stringify(body);
  const req=Readable.from([Buffer.from(raw)]);
  req.url=url;req.method=method;req.headers={'content-length':String(Buffer.byteLength(raw))};
  if(auth)req.headers.authorization='Bearer '+auth;
  if(origin)req.headers.origin=origin;
  let statusCode,output='';
  const res={writeHead(code){statusCode=code;},end(value=''){output+=value;}};
  const handled=await route(req,res);
  return {handled,statusCode,body:output?JSON.parse(output):null};
 }
 return {send,cleanup:()=>fs.rm(directory,{recursive:true,force:true})};
}
test('actual Node route issues and resolves durable token with verified co-owner',async()=>{
 const f=await fixture();try{
  const issued=await f.send();
  assert.equal(issued.statusCode,201);
  assert.equal(issued.body.paymentEligible,false);
  const found=await f.send({url:'/dev/intake-links/inspect',body:{token:issued.body.token}});
  assert.equal(found.statusCode,200);
  assert.equal(found.body.intakeSubmissionId,'intake-1');
  assert.equal(found.body.paymentEligible,false);
 }finally{await f.cleanup();}
});
test('unauthenticated and cross-origin requests are blocked',async()=>{
 const f=await fixture();try{
  assert.equal((await f.send({auth:null})).statusCode,401);
  assert.equal((await f.send({origin:'https://example.com'})).statusCode,403);
 }finally{await f.cleanup();}
});
test('duplicate intake requests fail closed without issuing a second token',async()=>{
 const f=await fixture();try{
  assert.equal((await f.send()).statusCode,201);
  const duplicate=await f.send();
  assert.equal(duplicate.statusCode,403);
  assert.equal(duplicate.body.paymentEligible,false);
 }finally{await f.cleanup();}
});

test('unknown DEV intake submission is rejected before token issuance',async()=>{
 const f=await fixture();try{
  const result=await f.send({body:{intakeSubmissionId:'not-in-dev-sheet'}});
  assert.equal(result.statusCode,403);
  assert.equal(result.body.reason,'INTAKE_SUBMISSION_UNVERIFIED');
  assert.equal(result.body.paymentEligible,false);
 }finally{await f.cleanup();}
});
