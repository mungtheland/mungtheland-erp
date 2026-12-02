'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {PNG}=require('./dev-contract-synthetic-local-archive');
const {createTestOnlySignatureOriginalReader:make}=require('./dev-test-only-signature-original');

const submissionId='SYNTHETIC_DEV_EXISTING';
const url='https://storage.tally.so/private/fixture?id=fake&accessToken=fake&signature=fake';
const expectedSha256=createHash('sha256').update(PNG).digest('hex');
const original={url,expectedSha256};
const selection={formId:'KplMQg',submissionId,mode:'TEST_ONLY',originals:[original]};
function fixture(row=selection,response={statusCode:200,body:PNG}){
 const calls=[];
 const reader=make({submissionReader:{kind:'TEST_ONLY_APPROVED_SUBMISSION_READ_ONLY',
  read:request=>{calls.push(request);return row;}},
 readOriginal:request=>{calls.push(request);return response;}});
 return {calls,inspect:()=>reader.inspect({submissionId})};
}
test('checks a single bound PNG while keeping evidence and activation gates closed',async()=>{
 const {inspect,calls}=fixture();
 const result=await inspect();
 assert.equal(result.originalObserved,true);
 assert.equal(result.referenceDigestMatched,true);
 assert.equal(result.byteLength,PNG.length);
 assert.equal(result.submissionTimeTermsVerified,false);
 assert.equal(result.contractSignedVerified,false);
 assert.equal(result.passIssuable,false);
 assert.equal(result.writes,0);
 assert.equal(calls[1].method,'GET');
 assert.equal(calls[1].redirect,'error');
 assert.ok(!JSON.stringify(result).includes(expectedSha256));
 assert.ok(!JSON.stringify(result).includes(url));
});
test('ambiguous, mismatched and untrusted references never request original bytes',async()=>{
 for(const row of [{...selection,formId:'OQGrdk'},{...selection,submissionId:'OTHER'},
  {...selection,originals:[original,original]},
  {...selection,originals:[{url:'https://example.invalid/attachment'}]}]){
  const f=fixture(row);
  assert.equal((await f.inspect()).originalObserved,false);
  assert.equal(f.calls.length,1);
 }
});
test('rejects redirects, truncated images and digest tampering',async()=>{
 for(const response of [{statusCode:302,body:PNG},{statusCode:200,body:PNG.subarray(0,-12)}])
  assert.equal((await fixture(selection,response).inspect()).reason,'TEST_ONLY_SIGNATURE_PNG_INVALID');
 const row={...selection,originals:[{url,expectedSha256:'0'.repeat(64)}]};
 assert.equal((await fixture(row).inspect()).reason,'TEST_ONLY_SIGNATURE_ORIGINAL_DIGEST_MISMATCH');
 const observed=await fixture({...selection,originals:[{url}]}).inspect();
 assert.equal(observed.originalObserved,true);
 assert.equal(observed.referenceDigestMatched,false);
});
