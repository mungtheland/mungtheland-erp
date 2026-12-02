'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {verifyDevContractV11Reference:verify}=require('./dev-contract-v11-reference');
const manifest=require('./DEV_CONTRACT_V11_REFERENCE_DIGESTS_2026-12-02.json');
const original=readFileSync(join(__dirname,'DEV_CONTRACT_V11_REPORTED_REFERENCE_2026-12-02.json'));

test('recalculates all 22 reference hashes without granting approved or submission status',()=>{
 assert.deepEqual(verify(),{
  status:'REPORTED_REFERENCE_MATCH_ONLY',hashCount:22,termsSha256:manifest.termsSha256,
  approvedPin:false,submissionTimeVerified:false
 });
});

test('rejects wrong contract version, date, form and same-version text or field changes',()=>{
 for(const edit of [
  r=>{r.version='1.0';},
  r=>{r.effectiveDate='2026-12-08';},
  r=>{r.sourceFormSlug='PRzER1';},
  r=>{r.termsText=r.termsText.replace('안전관리','안전 관리');},
  r=>{r.consents[0].prompt+=' ';},
  r=>{r.consents[1].option+='.';},
  r=>{r.consents[2].requiredObserved=false;},
  r=>{r.signature.prompt+=' ';},
  r=>{r.signerName.prompt+=' ';},
  r=>{r.approvedPin=true;}
 ]){
  const snapshot=JSON.parse(original);
  edit(snapshot);
  assert.throws(()=>verify(Buffer.from(JSON.stringify(snapshot))),/DEV_CONTRACT_REFERENCE_/);
 }
});

test('rejects a corrupted hash from each manifest field',()=>{
 const wrong='0'.repeat(64);
 for(const edit of [
  m=>{m.termsSha256=wrong;},
  m=>{m.termsByteLength++;},
  m=>{m.snapshotFileSha256=wrong;},
  m=>{m.articleSha256[7].sha256=wrong;},
  m=>{m.consentPromptHashes[4].promptSha256=wrong;},
  m=>{m.consentPromptHashes[4].optionSha256=wrong;},
  m=>{m.signaturePromptSha256=wrong;},
  m=>{m.signerNamePromptSha256=wrong;}
 ]){
  const changed=structuredClone(manifest);
  edit(changed);
  assert.throws(()=>verify(original,changed),/DEV_CONTRACT_REFERENCE_DIGEST_MISMATCH/);
 }
});

test('replacing snapshot and snapshot hash together still fails the independent pin',()=>{
 const changed=Buffer.concat([original,Buffer.from(' ')]);
 const snapshotFileSha256=require('node:crypto').createHash('sha256').update(changed).digest('hex');
 assert.throws(()=>verify(changed,{...manifest,snapshotFileSha256}),/DEV_CONTRACT_REFERENCE_PIN_MISMATCH/);
});
