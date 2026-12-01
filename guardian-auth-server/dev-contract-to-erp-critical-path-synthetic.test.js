'use strict';
// Test-only integration of local synthetic file archive with preexisting
// contract-evidence claim checker; NO payment/pass/attendance production call.
const test=require('node:test');
const assert=require('node:assert/strict');
const os=require('node:os');
const path=require('node:path');
const fs=require('node:fs/promises');
const {createHash}=require('node:crypto');
const {PINS}=require('./dev-tally-current-question-pins');
const {CONTRACT,PNG,writeSyntheticLocalArchive:write,
 verifySyntheticLocalArchive:verify}=
 require('./dev-contract-synthetic-local-archive');
const {CONSENTS,assessDevEvidenceBatch:check}=
 require('./dev-contract-evidence-linkage-plan');
const sha=b=>createHash('sha256').update(b).digest('hex');
const ID='SYNTHETIC_DEV_PIPELINE';
const original=()=>({
 sourceFormId:'OQGrdk',submissionId:ID,
 submittedAt:'2026-11-29T05:03:00.000Z',
 terms:{version:'1.0',effectiveDate:'2026-12-07',
  snapshotSource:'CURRENT_FORM_BLOCKS_ONLY',originalCaptured:false,
  sha256:sha(CONTRACT),clauseNumbers:[1,2,3,4,5,6,7,8],
  publishedVersionAtSubmissionVerified:false},
 consents:Object.assign(Object.fromEntries(CONSENTS.map(name=>
  [name,{questionId:PINS[name].questionId,value:true,
   sourceSubmissionId:ID}])),{
  marketing:{questionId:PINS.marketing.questionId,value:false,
   sourceSubmissionId:ID}
 }),
 signature:{mimeType:'image/png',originalBytesObserved:true,
  byteLength:PNG.length,sha256:sha(PNG),
  sourceQuestionId:PINS.signature.questionId,
  sourceSubmissionId:ID,signerBindingVerified:false},
 webhook:{providerHmacVerified:false,sourceSubmissionId:ID,
  durableReplayLedgerVerified:false},
 sheet:{authenticatedRead:false,submissionId:ID},
 archive:{receiptVerified:false,submissionId:ID,
  termsSha256:sha(CONTRACT),signatureSha256:sha(PNG),
  durableAndTamperEvident:false}
});
async function withDir(fn){
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'mungderland-critical-path-'));
 try{await fn(dir);}finally{await fs.rm(dir,{recursive:true,force:true});}
}
function staysBlocked(r){
 assert.equal(r.status,'NEEDS_REVIEW');
 assert.equal(r.contractSignedVerified,false);
 assert.equal(r.erpApproved,false);
 assert.equal(r.paymentEligible,false);
 assert.equal(r.passIssuable,false);
 assert.equal(r.deploymentAllowed,false);
 assert.equal(r.writes,0);
}
test('local synthetic files can be reread but 11/29 contracts remain blocked',async()=>{
 await withDir(async root=>{
  const a=await write({root,fixtureId:ID});
  assert.equal(a.syntheticFilesRereadAndMatched,true);
  staysBlocked(check({records:[original()]}));
  const result=check({records:[original()]});staysBlocked(result);
  assert.equal(result.reasonCounts.PRE_EFFECTIVE_TEST_SUBMISSION,1);
  assert.equal(result.reasonCounts.CONTRACT_VERSION_UNVERIFIED,1);
  assert.equal(result.reasonCounts.ARCHIVE_RECEIPT_NOT_VERIFIED,1);
  assert.equal(result.reasonCounts.WEBHOOK_PROVIDER_HMAC_NOT_VERIFIED,1);
 });
});
test('tampered local synthetic artifact cannot be accepted as evidence',async()=>{
 await withDir(async root=>{
  await write({root,fixtureId:ID});
  await fs.writeFile(path.join(root,ID,'signature.synthetic.png'),'TAMPERED');
  const v=await verify({root,fixtureId:ID});
  assert.equal(v.syntheticFilesRereadAndMatched,false);
  const r=check({records:[original()]});staysBlocked(r);
  assert.equal(r.reasonCounts.ARCHIVE_INTEGRITY_NOT_PROVEN,1);
 });
});
test('fabricated all-true evidence flags still cannot activate ERP issuance',()=>{
 const input=original();
 input.submittedAt='2026-12-07T09:00:00.000Z';
 input.terms.version='1.1';
 input.terms.snapshotSource='SUBMISSION_TIME_PRESENTED_TERMS';
 input.terms.originalCaptured=true;
 input.terms.publishedVersionAtSubmissionVerified=true;
 input.signature.signerBindingVerified=true;
 input.webhook.eventId='SYNTHETIC_DEV_EVENT';
 input.webhook.providerHmacVerified=true;
 input.webhook.durableReplayLedgerVerified=true;
 input.sheet.authenticatedRead=true;
 input.archive.receiptVerified=true;
 input.archive.durableAndTamperEvident=true;
 const r=check({records:[input]});staysBlocked(r);
 assert.equal(r.upstreamClaimsAuthenticated,false);
 assert.equal(r.actualProductionReleaseGateNotConnected,true);
 assert.equal(r.allClaimChecksPassingStillNeedsIndependentVerification,true);
});