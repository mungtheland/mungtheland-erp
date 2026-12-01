'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {createDevIntakeLinkRuntime}=require('./tally-payment-intake-link-runtime');
test('DEV runtime issues a durable token and resolves it after restart, without payment authorization',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'mung-link-runtime-'));
 await fs.chmod(dir,0o700);
 const config={privateDirectory:dir,allowedSubjectIds:['owner-a','owner-b'],
  verifyIntakeSubmission:async id=>id==='intake-001',
  authenticate:async t=>t==='valid'?{verified:true,status:'active',role:'co-owner',subjectId:'owner-a'}:null};
 try{
  const runtime=createDevIntakeLinkRuntime(config);
  const issued=await runtime.issue({intakeSubmissionId:'intake-001',idToken:'valid'});
  assert.equal(issued.status,'LINK_TOKEN_ISSUED');
  assert.equal(issued.paymentEligible,false);
  const restarted=createDevIntakeLinkRuntime(config);
  const found=await restarted.inspect({token:issued.token,idToken:'valid'});
  assert.equal(found.intakeSubmissionId,'intake-001');
  assert.equal(found.paymentEligible,false);
  assert.equal((await restarted.inspect({token:issued.token,idToken:'invalid'})).reason,'CO_OWNER_PERMISSION_REQUIRED');
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});
