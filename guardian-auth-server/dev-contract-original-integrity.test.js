'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {PROJECT,MAX_ORIGINAL_BYTES,createDevContractOriginalIntegrityCheck}=
 require('./dev-contract-original-integrity');
const ID='DEV-INTAKE-0001';
const sha=b=>createHash('sha256').update(b).digest('hex');
const bytes=Buffer.from('SYNTHETIC-DEV-CONTRACT-PACKAGE: NO PERSONAL INFORMATION');
const terms=sha(Buffer.from('SYNTHETIC-APPROVED-TERMS-V1.1'));
const manifest=()=>({
 projectId:PROJECT,environment:'DEV',intakeSubmissionId:ID,
 captureSource:'VERIFIED_INGESTION',objectType:'SIGNED_CONTRACT_PACKAGE',
 preservationState:'PRESERVED_IMMUTABLE',
 archiveId:'DEV-ARCHIVE-0001',contractId:'DEV-CONTRACT-0001',
 version:'1.1',effectiveDate:'2026-12-07',
 capturedAt:'2026-12-07T04:00:00.000Z',
 originalSha256:sha(bytes),termsSha256:terms
});
const pin=()=>({projectId:PROJECT,environment:'DEV',status:'APPROVED_PINNED',
 version:'1.1',effectiveDate:'2026-12-07',termsSha256:terms});
function fixture({record=manifest(),version=pin(),object=bytes,failAt=null}={}){
 const calls=[];
 const service=createDevContractOriginalIntegrityCheck({
  archiveReader:{
   kind:'DEV_TRUSTED_ARCHIVE_READ_ONLY',
   readManifest:async id=>{
    calls.push(['manifest',id]);if(failAt==='manifest')throw Error('SECRET_MANIFEST_ERROR');
    return record;
   },
   readOriginalBytes:async(id,opts)=>{
    calls.push(['bytes',id,opts.maxBytes]);
    if(failAt==='bytes')throw Error('SECRET_ORIGINAL_ERROR');
    return object;
   }
  },
  termsRegistry:{
   kind:'DEV_APPROVED_TERMS_REGISTRY_READ_ONLY',
   readApprovedPin:async v=>{
    calls.push(['pin',v]);if(failAt==='pin')throw Error('SECRET_REGISTRY_ERROR');
    return version;
   }
  }
 });
 return {service,calls};
}
const safe=x=>{
 assert.equal(x.status,'NEEDS_REVIEW');
 assert.equal(x.readOnly,true);assert.equal(x.environment,'DEV');
 assert.equal(x.contractSignedVerified,false);
 assert.equal(x.signerIdentityVerified,false);
 assert.equal(x.paymentEligible,false);assert.equal(x.passIssuable,false);
 assert.equal(x.erpApproved,false);assert.equal(x.writes,0);
};
test('matching bytes and independent pin still require identity and contract acceptance review',async()=>{
 const f=fixture(),result=await f.service.inspect(ID);
 safe(result);
 assert.equal(result.reason,'DEV_CONTRACT_IDENTITY_AND_ACCEPTANCE_UNVERIFIED');
 assert.equal(result.bytesMatch,true);
 assert.equal(result.contractVersionPinned,true);
 assert.deepEqual(f.calls,[
  ['manifest',ID],['pin','1.1'],['bytes','DEV-ARCHIVE-0001',MAX_ORIGINAL_BYTES]]);
 assert.equal(JSON.stringify(result).includes('DEV-ARCHIVE-0001'),false);
 assert.equal(JSON.stringify(result).includes(terms),false);
});
test('missing original archive is review-required',async()=>{
 const f=fixture({record:null}),r=await f.service.inspect(ID);
 safe(r);assert.equal(r.reason,'DEV_CONTRACT_ARCHIVE_MISSING');
 assert.deepEqual(f.calls,[['manifest',ID]]);
});
test('untrusted project, wrong intake, wrong source or type never open archive bytes',async()=>{
 for(const change of [
  {projectId:'PRODUCTION'},{environment:'PROD'},{intakeSubmissionId:'ANOTHER-INTAKE'},
  {captureSource:'GOOGLE_SHEETS'},{captureSource:'MANUAL_COPY'},
  {objectType:'SIGNATURE_IMAGE_ONLY'},
  {preservationState:'MUTABLE'},
  {originalSha256:'0'.repeat(63)}
 ]){
  const f=fixture({record:{...manifest(),...change}}),r=await f.service.inspect(ID);
  safe(r);assert.equal(r.reason,'DEV_CONTRACT_ARCHIVE_PROVENANCE_UNVERIFIED');
  assert.deepEqual(f.calls,[['manifest',ID]]);
 }
});
test('unapproved, unknown, wrong-version and wrong-terms pin fail before bytes read',async()=>{
 for(const change of [
  {status:'DRAFT'},{projectId:'PROD'},{environment:'PROD'},
  {version:'1.0'},{effectiveDate:'2026-12-08'},
  {termsSha256:'0'.repeat(64)}
 ]){
  const f=fixture({version:{...pin(),...change}}),r=await f.service.inspect(ID);
  safe(r);assert.equal(r.reason,'DEV_CONTRACT_TERMS_VERSION_NOT_PINNED');
  assert.equal(f.calls.length,2);
 }
 const f=fixture({version:null});
 assert.equal((await f.service.inspect(ID)).reason,'DEV_CONTRACT_TERMS_VERSION_NOT_PINNED');
});
test('changed or truncated archived bytes fail SHA-256 integrity check',async()=>{
 for(const corrupt of [
  Buffer.from('A DIFFERENT CONTRACT PACKAGE'),
  bytes.subarray(0,bytes.length-2)
 ]){
  const f=fixture({object:corrupt}),r=await f.service.inspect(ID);
  safe(r);assert.equal(r.reason,'DEV_CONTRACT_ORIGINAL_DIGEST_MISMATCH');
 }
});
test('empty, oversized or non-Buffer original is rejected',async()=>{
 for(const object of [Buffer.alloc(0),Buffer.alloc(MAX_ORIGINAL_BYTES+1),null,
  'https://file.example/signed-link',{}]){
  const f=fixture({object}),r=await f.service.inspect(ID);
  safe(r);assert.equal(r.reason,'DEV_CONTRACT_ORIGINAL_BYTES_INVALID');
 }
});
test('reader outages return generic non-sensitive failures and no writes',async()=>{
 for(const [failAt,reason]of [
  ['manifest','DEV_CONTRACT_ARCHIVE_READ_UNAVAILABLE'],
  ['pin','DEV_CONTRACT_TERMS_REGISTRY_UNAVAILABLE'],
  ['bytes','DEV_CONTRACT_ARCHIVE_OBJECT_UNAVAILABLE']
 ]){
  const f=fixture({failAt}),r=await f.service.inspect(ID);
  safe(r);assert.equal(r.reason,reason);
  assert.equal(JSON.stringify(r).includes('SECRET_'),false);
 }
});
test('client input is intake ID only; invalid values do not call readers',async()=>{
 const f=fixture();
 for(const id of [null,'','bad/id','x'.repeat(161),{id:ID}]){
  const r=await f.service.inspect(id);
  safe(r);assert.equal(r.reason,'DEV_INTAKE_SUBMISSION_ID_INVALID');
 }
 assert.equal(f.calls.length,0);
});
test('Sheets-based or missing adapters cannot be trusted as an immutable archive',()=>{
 const good=fixture();
 assert.ok(good.service);
 assert.throws(()=>createDevContractOriginalIntegrityCheck({}),/DEV_CONTRACT_ORIGINAL_TRUSTED_READERS_REQUIRED/);
 assert.throws(()=>createDevContractOriginalIntegrityCheck({
  archiveReader:{kind:'GOOGLE_SHEETS_READ_ONLY',readManifest(){},readOriginalBytes(){}},
  termsRegistry:{kind:'DEV_APPROVED_TERMS_REGISTRY_READ_ONLY',readApprovedPin(){}}
 }),/DEV_CONTRACT_ORIGINAL_TRUSTED_READERS_REQUIRED/);
});
