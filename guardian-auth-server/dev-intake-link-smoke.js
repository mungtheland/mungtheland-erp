'use strict';
// DEV-only smoke test for the loopback API. No Firebase token is logged or persisted.
// Usage: MD_DEV_FIREBASE_ID_TOKEN=<token> node dev-intake-link-smoke.js
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const base=process.env.MD_DEV_LINK_BASE_URL||'http://127.0.0.1:8787';
const idToken=process.env.MD_DEV_FIREBASE_ID_TOKEN;
if(!/^http:\/\/127\.0\.0\.1:\d{2,5}$/.test(base))throw Error('LOOPBACK_ONLY');
if(typeof idToken!=='string'||!idToken)throw Error('FIREBASE_ID_TOKEN_REQUIRED');
async function post(path,body,auth=idToken){
 const res=await fetch(base+path,{method:'POST',headers:{authorization:'Bearer '+auth,'content-type':'application/json'},
  body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
 return {status:res.status,body:await res.json()};
}
(async()=>{
 const id='DEV-SMOKE-'+randomUUID();
 const issued=await post('/dev/intake-links/issue',{intakeSubmissionId:id});
 assert.equal(issued.status,201,JSON.stringify({step:'issue',status:issued.status,reason:issued.body?.reason}));
 assert.equal(issued.body.paymentEligible,false);
 const token=issued.body.token;
 assert.match(token,/^[A-Za-z0-9_-]{43}$/);
 const inspected=await post('/dev/intake-links/inspect',{token});
 assert.equal(inspected.status,200);
 assert.equal(inspected.body.intakeSubmissionId,id);
 assert.equal(inspected.body.paymentEligible,false);
 const duplicate=await post('/dev/intake-links/issue',{intakeSubmissionId:id});
 assert.notEqual(duplicate.status,201);
 assert.equal(duplicate.body.paymentEligible,false);
 const unauthorized=await post('/dev/intake-links/inspect',{token},'invalid-test-token');
 assert.notEqual(unauthorized.status,200);
 // Do not print tokens, PII, or Firebase credentials.
 process.stdout.write('PASS: issue, inspect, duplicate blocked, invalid auth blocked, payment disabled\n');
})().catch(err=>{process.stderr.write('FAIL: '+err.message.replace(/[A-Za-z0-9_-]{43,}/g,'[REDACTED]')+'\n');process.exitCode=1;});
