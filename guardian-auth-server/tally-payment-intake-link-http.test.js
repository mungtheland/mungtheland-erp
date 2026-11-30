'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createDevIntakeLinkHttpHandler}=require('./tally-payment-intake-link-http');
const token='abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG';
function fixture(){
 let calls=0;
 const handle=createDevIntakeLinkHttpHandler({runtime:{
  issue:async({idToken,intakeSubmissionId})=>{calls++;return idToken==='owner'?{status:'LINK_TOKEN_ISSUED',token,intakeSubmissionId,paymentEligible:false}:{status:'NEEDS_REVIEW',paymentEligible:false};},
  inspect:async({idToken})=>{calls++;return idToken==='owner'?{status:'INTAKE_REFERENCE_FOUND',intakeSubmissionId:'intake-1',paymentEligible:false}:{status:'NEEDS_REVIEW',paymentEligible:false};}
 }});
 return {handle,calls:()=>calls};
}
test('rejects unauthenticated requests without touching runtime',async()=>{
 const f=fixture();const r=await f.handle({method:'POST',path:'/dev/intake-links/issue',body:{intakeSubmissionId:'intake-1'}});
 assert.equal(r.statusCode,401);assert.equal(f.calls(),0);
});
test('authenticated issue returns DEV token but no payment eligibility',async()=>{
 const f=fixture();const r=await f.handle({method:'POST',path:'/dev/intake-links/issue',headers:{authorization:'Bearer owner'},body:{intakeSubmissionId:'intake-1'}});
 assert.equal(r.statusCode,201);assert.equal(r.body.paymentEligible,false);assert.equal(r.headers['cache-control'],'no-store');
});
test('authenticated inspect resolves intake only',async()=>{
 const f=fixture();const r=await f.handle({method:'POST',path:'/dev/intake-links/inspect',headers:{authorization:'Bearer owner'},body:{token}});
 assert.equal(r.statusCode,200);assert.equal(r.body.paymentEligible,false);
});
test('unknown path and GET are blocked',async()=>{
 const f=fixture();assert.equal((await f.handle({method:'POST',path:'/prod/intake-links/issue'})).statusCode,404);
 assert.equal((await f.handle({method:'GET',path:'/dev/intake-links/issue'})).statusCode,405);assert.equal(f.calls(),0);
});
test('invalid token rejected before runtime',async()=>{
 const f=fixture();const r=await f.handle({method:'POST',path:'/dev/intake-links/inspect',headers:{authorization:'Bearer owner'},body:{token:'bad'}});
 assert.equal(r.statusCode,400);assert.equal(f.calls(),0);
});
test('non-owner rejected by runtime',async()=>{
 const f=fixture();const r=await f.handle({method:'POST',path:'/dev/intake-links/issue',headers:{authorization:'Bearer stranger'},body:{intakeSubmissionId:'intake-1'}});
 assert.equal(r.statusCode,403);assert.equal(r.body.paymentEligible,false);
});
