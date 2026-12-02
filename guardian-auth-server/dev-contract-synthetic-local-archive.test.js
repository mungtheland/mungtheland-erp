'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const os=require('node:os');
const fs=require('node:fs/promises');
const path=require('node:path');
const {FORM,PROJECT,CONTRACT,PNG,writeSyntheticLocalArchive:write,
 verifySyntheticLocalArchive:verify}=require('./dev-contract-synthetic-local-archive');
const ID='SYNTHETIC_DEV_CASE';
async function withinTemp(fn){
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'mungderland-synthetic-dev-'));
 try{await fn(root);}finally{await fs.rm(root,{recursive:true,force:true});}
}
function safe(v){
 assert.equal(v.status,'NEEDS_REVIEW');
 assert.equal(v.environment,'DEV');assert.equal(v.projectId,PROJECT);
 assert.equal(v.sourceFormId,FORM);assert.equal(v.syntheticOnly,true);
 assert.equal(v.initialNewSpendBudgetKrw,0);
 for(const key of ['providerSourceAuthenticated',
  'termsDisplayedAtSubmissionVerified','archiveLegallyImmutable',
  'independentBackupVerified','contractSignedVerified','erpApproved',
  'paymentEligible','passIssuable','deploymentAllowed'])
  assert.equal(v[key],false);
 const raw=JSON.stringify(v);
 for(const prohibited of ['accessToken','PRIVATE_PERSON','SYNTHETIC_DEV_CASE',
   'CONTRACT_PRIVATE','AUTHORIZATION'])assert.equal(raw.includes(prohibited),false);
}
test('synthetic-only contract and fake PNG are stored and reread',async()=>{
 await withinTemp(async root=>{
  const options={root,fixtureId:ID},v=await write(options);safe(v);
  assert.equal(v.reason,'DEV_SYNTHETIC_ARCHIVE_CREATED_TEST_ONLY');
  assert.equal(v.syntheticFileWriteCount,3);
  assert.equal(v.syntheticFilesRereadAndMatched,true);
  const recheck=await verify(options);safe(recheck);
  assert.equal(recheck.reason,'DEV_SYNTHETIC_FILES_REREAD_MATCH_ONLY');
  assert.equal(recheck.syntheticFilesRereadAndMatched,true);
  assert.deepEqual((await fs.readdir(path.join(root,ID))).sort(),
   ['contract.synthetic.txt','receipt.json','signature.synthetic.png']);
 });
});
test('identical fixture cannot overwrite archive',async()=>{
 await withinTemp(async root=>{
  await write({root,fixtureId:ID});
  const v=await write({root,fixtureId:ID});safe(v);
  assert.equal(v.reason,'DEV_SYNTHETIC_ARCHIVE_DUPLICATE');
  assert.equal(v.writes,0);
 });
});
test('mutating saved contract is detected',async()=>{
 await withinTemp(async root=>{
  await write({root,fixtureId:ID});
  await fs.writeFile(path.join(root,ID,'contract.synthetic.txt'),'tampered');
  const v=await verify({root,fixtureId:ID});safe(v);
  assert.equal(v.reason,'DEV_SYNTHETIC_ARCHIVE_TAMPER_DETECTED');
 });
});
test('mutating saved signature is detected',async()=>{
 await withinTemp(async root=>{
  await write({root,fixtureId:ID});
  await fs.writeFile(path.join(root,ID,'signature.synthetic.png'),'tampered');
  const v=await verify({root,fixtureId:ID});safe(v);
  assert.equal(v.reason,'DEV_SYNTHETIC_ARCHIVE_TAMPER_DETECTED');
 });
});
test('mutating receipt digest is detected',async()=>{
 await withinTemp(async root=>{
  await write({root,fixtureId:ID});
  const p=path.join(root,ID,'receipt.json');
  const receipt=JSON.parse(await fs.readFile(p,'utf8'));
  receipt.contractSha256='a'.repeat(64);
  await fs.writeFile(p,JSON.stringify(receipt));
  const v=await verify({root,fixtureId:ID});safe(v);
  assert.equal(v.reason,'DEV_SYNTHETIC_ARCHIVE_TAMPER_DETECTED');
 });
});
test('untrusted form IDs, real customer IDs and path traversal are rejected',async()=>{
 await withinTemp(async root=>{
  for(const invalid of [
   {root,fixtureId:'REAL_CUSTOMER_123'},
   {root,fixtureId:'../SYNTHETIC_DEV_ABC'},
   {root,fixtureId:ID,formId:'PRzER1'},
   {root,fixtureId:ID,formId:'VpJWxM'},
   {root,fixtureId:ID,mode:'REAL'},
   {root,fixtureId:'SYNTHETIC_DEV_lowercase'}
  ]){
   const v=await write(invalid);safe(v);
   assert.equal(v.reason,'DEV_SYNTHETIC_ARCHIVE_INPUT_REJECTED');
  }
  assert.deepEqual(await fs.readdir(root),[]);
 });
});
test('missing root is not silently created',async()=>{
 const v=await write({root:'/mungderland-nonexistent-root-000001',
  fixtureId:ID});
 safe(v);assert.equal(v.reason,'DEV_SYNTHETIC_ARCHIVE_IO_FAILURE');
});
test('symlinks in archived files are never considered valid artifacts',async()=>{
 await withinTemp(async root=>{
  await write({root,fixtureId:ID});
  const signature=path.join(root,ID,'signature.synthetic.png');
  await fs.unlink(signature);
  try{await fs.symlink(path.join(root,ID,'contract.synthetic.txt'),signature);}
  catch(e){if(process.platform==='win32'&&['EPERM','EACCES'].includes(e.code))return;throw e;}
  const v=await verify({root,fixtureId:ID});safe(v);
  assert.equal(v.reason,'DEV_SYNTHETIC_ARCHIVE_NOT_REGULAR');
 });
});
test('public fixture is not actual electronic signature or customer terms',()=>{
 assert.equal(CONTRACT.toString().includes('SYNTHETIC_CONTRACT_ONLY'),true);
 assert.equal(PNG.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
 assert.equal(FORM,'OQGrdk');
});
test('no files written by verify of nonexistent archive',async()=>{
 await withinTemp(async root=>{
  const v=await verify({root,fixtureId:'SYNTHETIC_DEV_MISSING'});safe(v);
  assert.equal(v.reason,'DEV_SYNTHETIC_ARCHIVE_IO_FAILURE');
  assert.deepEqual(await fs.readdir(root),[]);
 });
});
test('concurrent writes commit once and leave no staged files',()=>withinTemp(async root=>{
 const input={root,fixtureId:ID};
 const results=await Promise.all(Array.from({length:8},()=>write(input)));
 assert.equal(results.filter(r=>r.reason==='DEV_SYNTHETIC_ARCHIVE_CREATED_TEST_ONLY').length,1);
 assert.equal(results.filter(r=>r.reason==='DEV_SYNTHETIC_ARCHIVE_DUPLICATE').length,7);
 assert.deepEqual(await fs.readdir(root),[ID]);
}));

test('recovery verifies a backup before restoring and never overwrites',()=>withinTemp(async backupRoot=>{
 await withinTemp(async root=>{
  const {restoreSyntheticLocalArchive:restore}=require('./dev-contract-synthetic-local-archive');
  const input={root,backupRoot,fixtureId:ID};
  assert.equal((await restore(input)).reason,'DEV_SYNTHETIC_BACKUP_UNVERIFIED');
  await write({root:backupRoot,fixtureId:ID});
  assert.equal((await restore(input)).syntheticFilesRereadAndMatched,true);
  assert.equal((await restore(input)).reason,'DEV_SYNTHETIC_ARCHIVE_DUPLICATE');
  const receipt=path.join(backupRoot,ID,'receipt.json');
  const metadata=JSON.parse(await fs.readFile(receipt,'utf8'));
  await fs.writeFile(receipt,JSON.stringify({...metadata,legalEvidence:true})+'\n');
  assert.equal((await restore(input)).reason,'DEV_SYNTHETIC_BACKUP_UNVERIFIED');
  assert.equal((await verify(input)).syntheticFilesRereadAndMatched,true);
 });
}));

test('POSIX group/other access is rejected', {skip:process.platform==='win32'},()=>withinTemp(async root=>{
 await fs.chmod(root,0o750);
 assert.equal((await write({root,fixtureId:ID})).reason,'DEV_SYNTHETIC_ARCHIVE_ACCESS_UNSAFE');
 await fs.chmod(root,0o700);
 await write({root,fixtureId:ID});
 await fs.chmod(path.join(root,ID,'receipt.json'),0o640);
 assert.equal((await verify({root,fixtureId:ID})).reason,'DEV_SYNTHETIC_ARCHIVE_ACCESS_UNSAFE');
}));

test('synthetic retention is derived from termination date and explicit policy days',()=>{
 const {planSyntheticContractRetention:plan}=require('./dev-contract-synthetic-local-archive');
 const result=plan({terminationDate:'2028-02-28',retentionDays:2});
 assert.equal(result.retainUntil,'2028-03-01');
 assert.equal(result.automaticDeletionAllowed,false);
 assert.equal(plan({terminationDate:'2028-02-30',retentionDays:2}).retainUntil,undefined);
 assert.equal(plan({terminationDate:'2028-02-28'}).retainUntil,undefined);
});
