'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {createDevContractTermsVersionRegistry:make,KNOWN_VERSIONS,PROJECT,MAX_TERMS_BYTES}=
 require('./dev-contract-terms-version-registry');
const ID='DEV-INTAKE-001';
const bytes=Buffer.from('SYNTHETIC APPROVED TERMS; NO REAL CONTRACT OR PERSON','utf8');
const hash=buf=>createHash('sha256').update(buf).digest('hex');
const examplePin=()=>({
 projectId:PROJECT,environment:'DEV',version:'1.0',status:'APPROVED_PINNED',
 approvalSource:'INDEPENDENT_OPERATOR_REGISTRY',approvalRecordImmutable:true,
 approvalRecordId:'DEV-APPROVAL-0001',approvedAt:'2026-11-30T12:00:00Z',
 effectiveFrom:'2026-12-01',effectiveUntil:null,termsSha256:hash(bytes)
});
const exampleEvidence=()=>({
 projectId:PROJECT,environment:'DEV',intakeSubmissionId:ID,
 captureSource:'VERIFIED_PROVIDER_INGESTION',
 sourceRecordAuthenticated:true,sourceRecordImmutable:true,
 displayedVersion:'1.0',displayedTermsSha256:hash(bytes),
 submittedAt:'2026-12-01T08:00:00Z'
});
function setup({pin=examplePin(),evidence=exampleEvidence(),original=bytes,
 err=null}={}){
 const calls=[];
 const service=make({
  approvedTermsReader:{
   kind:'DEV_APPROVED_TERMS_REGISTRY_READ_ONLY',
   readApprovedPin:async version=>{calls.push('pin:'+version);
    if(err==='pin')throw Error('SECRET_PIN_ERROR');return pin;},
   readExactTermsBytes:async version=>{calls.push('bytes:'+version);
    if(err==='bytes')throw Error('SECRET_BYTES_ERROR');return original;}
  },
  submissionEvidenceReader:{
   kind:'DEV_TRUSTED_SUBMISSION_EVIDENCE_READ_ONLY',
   readSubmissionTerms:async id=>{calls.push('submission:'+id);
    if(err==='submission')throw Error('SECRET_EVIDENCE_ERROR');return evidence;}
  }
 });
 return {service,calls};
}
function safe(r){
 assert.equal(r.status,'NEEDS_REVIEW');assert.equal(r.environment,'DEV');
 assert.equal(r.readOnly,true);assert.equal(r.writes,0);
 for(const k of ['contractSignedVerified','signerIdentityVerified','erpApproved',
  'paymentEligible','passIssuable'])assert.equal(r[k],false);
 assert.equal(JSON.stringify(r).includes('SECRET'),false);
}
test('unverified current Tally v1.0 and code fixture v1.1 are distinct and never approved',()=>{
 assert.deepEqual(KNOWN_VERSIONS.map(x=>x.version),['1.0','1.1']);
 for(const x of KNOWN_VERSIONS){
  assert.equal(x.approval,'NOT_VERIFIED');
  assert.equal(x.submittedAtEvidence,'NOT_AVAILABLE');
 }
 assert.equal(Object.isFrozen(KNOWN_VERSIONS),true);
 assert.equal(Object.isFrozen(KNOWN_VERSIONS[0]),true);
});
test('matching synthetic pin only validates bytes, never signature or payment',async()=>{
 const {service,calls}=setup(),r=await service.inspectSubmission(ID);safe(r);
 assert.equal(r.reason,'DEV_TERMS_PIN_MATCH_ONLY');
 assert.equal(r.termsVersionPinned,true);
 assert.equal(r.termsDigestMatches,true);
 assert.equal(r.submissionTermsMatch,true);
 assert.deepEqual(calls,['submission:'+ID,'pin:1.0','bytes:1.0']);
 assert.equal(JSON.stringify(r).includes(hash(bytes)),false);
});
test('reject absence or unapproved status, before reading terms bytes',async()=>{
 for(const [pin,expected] of [[null,'DEV_TERMS_VERSION_NOT_PINNED'],
  [{...examplePin(),status:'DRAFT'},'DEV_TERMS_VERSION_NOT_APPROVED']]){
  const f=setup({pin}),r=await f.service.inspectSubmission(ID);
  safe(r);assert.equal(r.reason,expected);
  assert.equal(f.calls.includes('bytes:1.0'),false);
 }
});
test('cannot relabel a v1.1 fixture as submission-time v1.0 proof',async()=>{
 const f=setup({evidence:{...exampleEvidence(),displayedVersion:'1.1'}});
 const r=await f.service.inspectSubmission(ID);safe(r);
 assert.equal(r.reason,'DEV_TERMS_PIN_PROVENANCE_UNVERIFIED');
 assert.equal(f.calls.includes('bytes:1.1'),false);
});
test('reject a submitted date before effective window, as observed on live form',async()=>{
 const f=setup({pin:{...examplePin(),effectiveFrom:'2026-12-07'}});
 const r=await f.service.inspectSubmission(ID);safe(r);
 assert.equal(r.reason,'DEV_TERMS_OUTSIDE_VALIDITY_WINDOW');
 assert.equal(f.calls.includes('bytes:1.0'),false);
});
test('reject a pin approved after the submission and expired versions',async()=>{
 const post=setup({pin:{...examplePin(),approvedAt:'2026-12-02T00:00:00Z'}});
 const x=await post.service.inspectSubmission(ID);safe(x);
 assert.equal(x.reason,'DEV_TERMS_PIN_POSTDATES_SUBMISSION');
 // Valid [start,end) interval; test a submission on the exclusive end date.
 const expired=setup({
  pin:{...examplePin(),effectiveUntil:'2026-12-02'},
  evidence:{...exampleEvidence(),submittedAt:'2026-12-02T08:00:00Z'}
 });
 const y=await expired.service.inspectSubmission(ID);safe(y);
 assert.equal(y.reason,'DEV_TERMS_OUTSIDE_VALIDITY_WINDOW');
});
test('reject tampered pinned terms and conflicting submitted terms',async()=>{
 const changed=setup({original:Buffer.from('ALTERED TERMS')});
 const x=await changed.service.inspectSubmission(ID);safe(x);
 assert.equal(x.reason,'DEV_TERMS_PIN_DIGEST_MISMATCH');
 const different=setup({evidence:{...exampleEvidence(),displayedTermsSha256:'0'.repeat(64)}});
 const y=await different.service.inspectSubmission(ID);safe(y);
 assert.equal(y.reason,'DEV_SUBMISSION_TERMS_DIGEST_MISMATCH');
});
test('reject missing, invalid and mutable submission-time provenance',async()=>{
 for(const example of [null,
  {...exampleEvidence(),captureSource:'TALLY_PUBLIC_WEBPAGE'},
  {...exampleEvidence(),sourceRecordAuthenticated:false},
  {...exampleEvidence(),sourceRecordImmutable:false},
  {...exampleEvidence(),submittedAt:'2026-02-30T08:00:00Z'},
  {...exampleEvidence(),displayedTermsSha256:'bad'},
  {...exampleEvidence(),environment:'PROD'},
  {...exampleEvidence(),intakeSubmissionId:'OTHER'}]){
  const f=setup({evidence:example});
  const r=await f.service.inspectSubmission(ID);safe(r);
  assert.equal(r.reason,example===null?'DEV_SUBMISSION_EVIDENCE_MISSING':
    'DEV_SUBMISSION_TERMS_PROVENANCE_UNVERIFIED');
  assert.equal(f.calls.some(x=>x.startsWith('pin:')),false);
 }
});
test('untrusted pin project, mutable approval, unsupported dates and hashes fail closed',async()=>{
 for(const change of [
  {projectId:'PRODUCTION'},{environment:'PROD'},
  {approvalSource:'TALLY_PUBLIC_PAGE'},
  {approvalRecordImmutable:false},{approvalRecordId:'bad/id'},
  {effectiveFrom:'2026-02-30'},
  {effectiveUntil:'2026-11-30'},
  {termsSha256:'0'.repeat(63)},{approvedAt:'not-utc'}
 ]){
  const f=setup({pin:{...examplePin(),...change}});
  const r=await f.service.inspectSubmission(ID);safe(r);
  assert.equal(r.reason,'DEV_TERMS_PIN_PROVENANCE_UNVERIFIED');
  assert.equal(f.calls.includes('bytes:1.0'),false);
 }
});
test('invalid, absent, or oversized canonical bytes fail closed',async()=>{
 for(const original of [null,'plain string',Buffer.alloc(0),Buffer.alloc(MAX_TERMS_BYTES+1)]){
  const f=setup({original}),r=await f.service.inspectSubmission(ID);safe(r);
  assert.equal(r.reason,'DEV_TERMS_ORIGINAL_BYTES_INVALID');
 }
});
test('read failures hide sensitive error text',async()=>{
 for(const [err,reason] of [
  ['submission','DEV_SUBMISSION_EVIDENCE_READ_UNAVAILABLE'],
  ['pin','DEV_TERMS_PIN_READ_UNAVAILABLE'],
  ['bytes','DEV_TERMS_BYTES_READ_UNAVAILABLE']
 ]){
  const f=setup({err}),r=await f.service.inspectSubmission(ID);safe(r);
  assert.equal(r.reason,reason);
 }
});
test('invalid intake ID and missing trusted adapters are rejected without reads',async()=>{
 const f=setup();
 for(const id of [null,'bad/id','',{}]){
  const r=await f.service.inspectSubmission(id);safe(r);
  assert.equal(r.reason,'DEV_INTAKE_ID_INVALID');
 }
 assert.deepEqual(f.calls,[]);
 assert.throws(()=>make({}),/DEV_TERMS_REGISTRY_TRUSTED_READERS_REQUIRED/);
 assert.throws(()=>make({approvedTermsReader:{kind:'TALLY_PUBLIC_FORM'}}),
  /DEV_TERMS_REGISTRY_TRUSTED_READERS_REQUIRED/);
});

test('effective and expiry days use KST midnight, including advance submissions',async()=>{
 const pin={...examplePin(),effectiveFrom:'2026-12-07',effectiveUntil:'2026-12-08'};
 for(const [submittedAt,reason] of [
  ['2026-12-06T14:59:59.999Z','DEV_TERMS_OUTSIDE_VALIDITY_WINDOW'],
  ['2026-12-06T15:00:00.000Z','DEV_TERMS_PIN_MATCH_ONLY'],
  ['2026-12-07T14:59:59.999Z','DEV_TERMS_PIN_MATCH_ONLY'],
  ['2026-12-07T15:00:00.000Z','DEV_TERMS_OUTSIDE_VALIDITY_WINDOW']
 ]){
  const {service}=setup({pin,evidence:{...exampleEvidence(),submittedAt}});
  const result=await service.inspectSubmission(ID);
  safe(result);
  assert.equal(result.reason,reason);
 }
});
