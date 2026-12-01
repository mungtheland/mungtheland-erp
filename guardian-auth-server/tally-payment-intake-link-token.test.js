'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createDevIntakeLinkService}=require('./tally-payment-intake-link-token');
const token='abcdefghijklmnopqrstuvwxyz0123456789';
function fixture(opts={}){
 const records=new Map();let writes=0;
 const service=createDevIntakeLinkService({
  generateToken:async()=>opts.badToken?'short':token,
  storeTokenOnce:async r=>{if(records.has(r.token))return false;records.set(r.token,r);writes++;return true;},
  lookupToken:async t=>records.get(t),
  authenticate:async()=>opts.unauthorized?{verified:false}:{verified:true,status:'active',role:'co-owner',subjectId:'owner-A'},
  allowedSubjectIds:['owner-A','owner-B'],
  verifyIntakeSubmission:async id=>id!=='missing'
 });
 return {service,getWrites:()=>writes};
}
test('co-owner can issue and inspect DEV token but never authorize payment',async()=>{
 const f=fixture();const issued=await f.service.issue({intakeSubmissionId:'intake-123',idToken:'auth'});
 assert.equal(issued.status,'LINK_TOKEN_ISSUED');assert.equal(issued.paymentEligible,false);
 const found=await f.service.inspect({token:issued.token,idToken:'auth'});
 assert.equal(found.intakeSubmissionId,'intake-123');assert.equal(found.paymentEligible,false);
 assert.equal(f.getWrites(),1);
});
test('missing intake submission fails closed before token storage',async()=>{
 const f=fixture();const result=await f.service.issue({intakeSubmissionId:'missing',idToken:'auth'});
 assert.equal(result.reason,'INTAKE_SUBMISSION_UNVERIFIED');assert.equal(f.getWrites(),0);
});
test('unauthorized operator cannot issue tokens',async()=>{
 const f=fixture({unauthorized:true});assert.equal((await f.service.issue({intakeSubmissionId:'intake-123',idToken:'auth'})).reason,'CO_OWNER_PERMISSION_REQUIRED');assert.equal(f.getWrites(),0);
});
test('invalid token generator fails closed',async()=>{
 const f=fixture({badToken:true});assert.equal((await f.service.issue({intakeSubmissionId:'intake-123',idToken:'auth'})).reason,'TOKEN_GENERATOR_UNTRUSTED');
});
test('unknown token cannot resolve an intake submission',async()=>{
 const f=fixture();assert.equal((await f.service.inspect({token,idToken:'auth'})).reason,'LINK_TOKEN_UNVERIFIED');
});
test('duplicate token is rejected rather than overwritten',async()=>{
 const f=fixture();await f.service.issue({intakeSubmissionId:'intake-123',idToken:'auth'});
 assert.equal((await f.service.issue({intakeSubmissionId:'intake-456',idToken:'auth'})).reason,'TOKEN_PERSISTENCE_UNCONFIRMED');assert.equal(f.getWrites(),1);
});
