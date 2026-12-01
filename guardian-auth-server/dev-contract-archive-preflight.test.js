'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {PROJECT,SOURCE_SLUG,CONSENTS,createDevContractArchivePreflight:make}=
 require('./dev-contract-archive-preflight');
const {MAX_BYTES}=require('./dev-contract-gcs-archive-store');
const ID='DEV-SYNTHETIC-INTAKE-001';
const TERMS='SYNTHETIC DISPLAYED CONTRACT, NOT A REAL AGREEMENT';
const sha=x=>createHash('sha256').update(x).digest('hex');
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jX6sAAAAASUVORK5CYII=','base64');
const questions=CONSENTS.map(x=>({key:x,exactPrompt:'SYNTHETIC PROMPT: '+x,selected:true}));
const hashes=()=>questions.map(x=>({key:x.key,promptSha256:sha(Buffer.from(x.exactPrompt))}));
function baseline(){
 const pkg={
  schema:'DEV_SIGNED_CONTRACT_PACKAGE_V1',projectId:PROJECT,environment:'DEV',
  intakeSubmissionId:ID,sourceFormSlug:SOURCE_SLUG,formRevisionId:'DEV-REV-001',
  submittedAt:'2026-12-08T09:00:00Z',displayedVersion:'1.0',
  exactDisplayedTerms:TERMS,consents:questions.map(x=>({...x})),
  signatureMime:'image/png',signatureBase64:PNG.toString('base64'),
  signerDeclaredName:'SYNTHETIC NAME ONLY - NO REAL PERSON'
 };
 const pin={
  projectId:PROJECT,environment:'DEV',version:'1.0',status:'APPROVED_PINNED',
  approvalSource:'INDEPENDENT_OPERATOR_REGISTRY',approvalRecordImmutable:true,
  approvalRecordId:'DEV-APPROVAL-SYNTHETIC-001',
  approvedAt:'2026-12-06T09:00:00Z',
  effectiveFrom:'2026-12-07',effectiveUntil:null,
  termsSha256:sha(Buffer.from(TERMS)),consentPromptHashes:hashes()
 };
 const evidence={
  projectId:PROJECT,environment:'DEV',intakeSubmissionId:ID,
  sourceFormSlug:SOURCE_SLUG,formRevisionId:pkg.formRevisionId,
  captureSource:'VERIFIED_PROVIDER_INGESTION',
  sourceRecordAuthenticated:true,sourceRecordImmutable:true,
  submittedAt:pkg.submittedAt,displayedVersion:pkg.displayedVersion,
  displayedTermsSha256:pin.termsSha256,signatureSha256:sha(PNG),
  signerDeclarationSha256:sha(Buffer.from(pkg.signerDeclaredName)),
  consentPromptHashes:hashes()
 };
 return {pkg,pin,evidence};
}
function fixture({packageChange={},pinChange={},evidenceChange={},originalOverride,
 termsOverride,missingEvidence=false,missingPin=false,failAt=null}={}){
 const {pkg,pin,evidence}=baseline();
 const changedPkg={...pkg,...packageChange};
 const raw=originalOverride!==undefined?originalOverride:Buffer.from(JSON.stringify(changedPkg));
 const savedEvidence=missingEvidence?null:{...evidence,originalPackageSha256:Buffer.isBuffer(raw)?sha(raw):sha(Buffer.from('missing')),...evidenceChange};
 const savedPin=missingPin?null:{...pin,...pinChange};
 const calls=[];
 const service=make({
  submissionReader:{
   kind:'DEV_TRUSTED_SUBMISSION_EVIDENCE_READ_ONLY',
   readVerifiedSubmission:async id=>{
    calls.push('source:'+id);
    if(failAt==='source')throw Error('SECRET_SOURCE');
    return savedEvidence;
   }
  },
  approvedTermsReader:{
   kind:'DEV_APPROVED_TERMS_REGISTRY_READ_ONLY',
   readApprovedPin:async version=>{
    calls.push('pin:'+version);
    if(failAt==='pin')throw Error('SECRET_PIN');
    return savedPin;
   },
   readExactTermsBytes:async version=>{
    calls.push('terms:'+version);
    if(failAt==='terms')throw Error('SECRET_TERMS');
    return termsOverride!==undefined?termsOverride:Buffer.from(TERMS);
   }
  },
  originalPackageReader:{
   kind:'DEV_TRUSTED_ORIGINAL_PACKAGE_READ_ONLY',
   readOriginalPackageBytes:async (id,options)=>{
    calls.push('original:'+id);
    assert.equal(options.maxBytes,MAX_BYTES);
    if(failAt==='original')throw Error('SECRET_ORIGINAL');
    return raw;
   }
  }
 });
 return {service,calls,raw,savedEvidence};
}
function safe(r){
 assert.equal(r.environment,'DEV');
 assert.equal(r.readOnly,true);
 assert.equal(r.writes,0);
 assert.equal(r.archiveWriteAuthorized,false);
 for(const key of ['contractSignedVerified','signerIdentityVerified',
  'erpApproved','paymentEligible','passIssuable'])assert.equal(r[key],false);
 const output=JSON.stringify(r);
 assert.equal(output.includes('SYNTHETIC NAME'),false);
 assert.equal(output.includes('signatureBase64'),false);
 assert.equal(output.includes('SECRET_'),false);
}
test('trusted synthetic evidence matches exact approved text, consents and image; still plan-only',async()=>{
 const f=fixture(),r=await f.service.inspect(ID);
 safe(r);assert.equal(r.status,'PLAN_ONLY');
 assert.equal(r.reason,'DEV_ARCHIVE_PREFLIGHT_PLAN_ONLY');
 assert.equal(r.termsVersionPinned,true);assert.equal(r.termsDigestMatches,true);
 assert.equal(r.requiredConsentsMatch,true);assert.equal(r.signatureBytesMatch,true);
 assert.equal(r.sourceAuthenticated,true);
 assert.equal(r.packageByteLength,f.raw.length);
 assert.deepEqual(f.calls,['source:'+ID,'pin:1.0','terms:1.0','original:'+ID]);
});
test('untrusted or missing adapters cannot instantiate gate',()=>{
 assert.throws(()=>make({}),/DEV_ARCHIVE_PREFLIGHT_TRUSTED_READERS_REQUIRED/);
 assert.throws(()=>make({submissionReader:{kind:'GOOGLE_SHEETS'}}),
  /DEV_ARCHIVE_PREFLIGHT_TRUSTED_READERS_REQUIRED/);
});
test('absent, tampered and untrusted provider records cannot reach package reader',async()=>{
 const changes=[
  {environment:'PROD'},{projectId:'production'},{sourceFormSlug:'PRzER1'},
  {captureSource:'TALLY_PUBLIC_PAGE'}, {sourceRecordAuthenticated:false},
  {sourceRecordImmutable:false},{intakeSubmissionId:'ANOTHER-INTAKE'},
  {submittedAt:'2026-02-30T09:00:00Z'},{displayedVersion:'v1.0'},
  {formRevisionId:'bad/id'}, {signerDeclarationSha256:'bad'},
  {signatureSha256:'bad'}
 ];
 for(const c of changes){
  const f=fixture({evidenceChange:c}),r=await f.service.inspect(ID);safe(r);
  assert.equal(r.reason,'DEV_ARCHIVE_PROVIDER_PROVENANCE_UNVERIFIED');
  assert.equal(f.calls.some(x=>x.startsWith('pin:')),false);
 }
 const missing=fixture({missingEvidence:true}),r=await missing.service.inspect(ID);safe(r);
 assert.equal(r.reason,'DEV_ARCHIVE_PROVIDER_EVIDENCE_MISSING');
});
test('unapproved and absent version pins never allow package inspection',async()=>{
 for(const opts of [{missingPin:true},{pinChange:{status:'DRAFT'}},
  {pinChange:{approvalRecordImmutable:false}},
  {pinChange:{approvedAt:'2026-12-09T09:00:00Z'}},
  {pinChange:{effectiveFrom:'2026-12-09'}}]){
  const f=fixture(opts),r=await f.service.inspect(ID);safe(r);
  assert.equal(r.reason,'DEV_ARCHIVE_TERMS_NOT_VERIFIED');
  assert.equal(f.calls.some(x=>x.startsWith('original:')),false);
 }
});
test('relabeling v1.0 source to v1.1 cannot be silently accepted',async()=>{
 const f=fixture({evidenceChange:{displayedVersion:'1.1'}}),
  r=await f.service.inspect(ID);safe(r);
 assert.equal(r.reason,'DEV_ARCHIVE_TERMS_NOT_VERIFIED');
 assert.equal(f.calls.some(x=>x.startsWith('original:')),false);
});
test('approved consent questions must match immutable provider questions',async()=>{
 const h=hashes();h[2]={...h[2],promptSha256:'0'.repeat(64)};
 const f=fixture({pinChange:{consentPromptHashes:h}}),r=await f.service.inspect(ID);safe(r);
 assert.equal(r.reason,'DEV_ARCHIVE_APPROVED_CONSENTS_NOT_VERIFIED');
 assert.equal(f.calls.some(x=>x.startsWith('original:')),false);
});
test('altered source package bytes fail SHA-256 before parsing',async()=>{
 const {pkg}=baseline();
 const raw=Buffer.from(JSON.stringify(pkg));
 const f=fixture({originalOverride:Buffer.concat([raw,Buffer.from('tampered')]),
   evidenceChange:{originalPackageSha256:sha(raw)}});
 const r=await f.service.inspect(ID);safe(r);
 assert.equal(r.reason,'DEV_ARCHIVE_PACKAGE_DIGEST_MISMATCH');
});
test('signed package source, contract text, and version must match provider snapshot',async()=>{
 const examples=[{intakeSubmissionId:'OTHER'}, {environment:'PROD'},
  {sourceFormSlug:'PRzER1'},{formRevisionId:'DEV-REV-OTHER'},
  {displayedVersion:'1.1'},
  {exactDisplayedTerms:'ALTERED SYNTHETIC TERMS'},
  {submittedAt:'2026-12-09T09:00:00Z'}];
 for(const packageChange of examples){
  const f=fixture({packageChange}),r=await f.service.inspect(ID);safe(r);
  assert.equal(r.reason,'DEV_ARCHIVE_PACKAGE_TERMS_MISMATCH');
 }
});
test('missing, altered or incorrect signer declaration never establishes acceptance',async()=>{
 const candidates=[
  {signerDeclaredName:''},
  {signerDeclaredName:'FALSIFIED NAME'},
  {signerDeclaredName:null}
 ];
 for(const packageChange of candidates){
  const f=fixture({packageChange}),r=await f.service.inspect(ID);safe(r);
  assert.equal(r.reason,'DEV_ARCHIVE_SIGNER_DECLARATION_MISMATCH');
 }
});
test('reject missing, reordered, unselected and rewritten consent selection records',async()=>{
 const {pkg}=baseline();
 const examples=[
  pkg.consents.slice(1),
  [...pkg.consents].reverse(),
  pkg.consents.map((x,i)=>i===1?{...x,selected:false}:x),
  pkg.consents.map((x,i)=>i===0?{...x,exactPrompt:'DIFFERENT WORDS'}:x)
 ];
 for(const consents of examples){
  const f=fixture({packageChange:{consents}}),r=await f.service.inspect(ID);safe(r);
  assert.equal(r.reason,'DEV_ARCHIVE_PACKAGE_CONSENTS_MISMATCH');
 }
});
test('reject modified signature or malformed image data',async()=>{
 const cases=[
  {signatureBase64:'not-base64'},
  {signatureMime:'application/pdf'},
  {signatureBase64:Buffer.from('not a png file').toString('base64')},
  {signatureBase64:Buffer.concat([PNG,Buffer.from('modified')]).toString('base64')}
 ];
 for(const packageChange of cases){
  const f=fixture({packageChange}),r=await f.service.inspect(ID);safe(r);
  assert.ok(['DEV_ARCHIVE_PACKAGE_SIGNATURE_INVALID','DEV_ARCHIVE_PACKAGE_SIGNATURE_MISMATCH'].includes(r.reason));
 }
});
test('invalid JSON and non-buffer or oversized original package fail closed',async()=>{
 for(const originalOverride of [Buffer.from('{bad JSON'),null,'not buffer',Buffer.alloc(0),Buffer.alloc(MAX_BYTES+1)]){
  const f=fixture({originalOverride}),r=await f.service.inspect(ID);safe(r);
  assert.ok(['DEV_ARCHIVE_PACKAGE_SCHEMA_INVALID',
   'DEV_ARCHIVE_PACKAGE_BYTES_INVALID'].includes(r.reason));
 }
});
test('source, pin, approved text and package reader outages are generic and safe',async()=>{
 for(const [failAt,reason] of [
  ['source','DEV_ARCHIVE_PROVIDER_EVIDENCE_READ_UNAVAILABLE'],
  ['pin','DEV_ARCHIVE_TERMS_PIN_READ_UNAVAILABLE'],
  ['terms','DEV_ARCHIVE_TERMS_NOT_VERIFIED'],
  ['original','DEV_ARCHIVE_PACKAGE_READ_UNAVAILABLE']]){
  const f=fixture({failAt}),r=await f.service.inspect(ID);safe(r);
  assert.equal(r.reason,reason);
 }
});
test('invalid intake ID is rejected without touching source',async()=>{
 const f=fixture();
 for(const id of [null,'',{},'bad/id','X'.repeat(161)]){
  const r=await f.service.inspect(id);safe(r);
  assert.equal(r.reason,'DEV_ARCHIVE_INTAKE_ID_INVALID');
 }
 assert.deepEqual(f.calls,[]);
});
test('source record and package payload never leak into preflight return',async()=>{
 const f=fixture(),r=await f.service.inspect(ID);
 safe(r);
 assert.equal('bytes'in r,false);
 assert.equal('signatureSha256'in r,false);
 assert.equal('signerDeclaredName'in r,false);
 assert.equal('exactDisplayedTerms'in r,false);
});
