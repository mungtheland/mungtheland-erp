'use strict';
// LOCAL SYNTHETIC ONLY: no live Tally, Sheets or guardian data, no cloud writes.
// A local integrity check is NOT durable/immutable legal evidence.
const fs=require('node:fs/promises');
const path=require('node:path');
const {createHash}=require('node:crypto');
const FORM='OQGrdk',PROJECT='mungtheland-guardian-test';
const CONTRACT=Buffer.from('MUNGDERLAND_SYNTHETIC_CONTRACT_ONLY\nDEV contract fixture 1.1, effective 2026-12-07. No guardian terms.\n','utf8');
// Public one-pixel PNG fixture; NOT an actual electronic signature.
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRLcAAAAASUVORK5CYII=','base64');
const ID=/^SYNTHETIC_DEV_[A-Z0-9_-]{1,36}$/;
const digest=v=>createHash('sha256').update(v).digest('hex');
const privateMode=stat=>process.platform==='win32'||
 ((stat.mode&0o077)===0&&stat.uid===process.getuid());
const receiptFor=fixtureId=>({
 kind:'MUNGDERLAND_SYNTHETIC_DEV_V1',formId:FORM,fixtureId,
 contractVersion:'1.1',effectiveDate:'2026-12-07',
 contractSha256:digest(CONTRACT),signatureSha256:digest(PNG),
 providerAuthenticated:false,legalEvidence:false
});
const receiptBytes=fixtureId=>Buffer.from(JSON.stringify(receiptFor(fixtureId))+'\n');
const fileLimits={
 'contract.synthetic.txt':100000,'signature.synthetic.png':100000,'receipt.json':8192
};
const deny=(reason,more={})=>Object.freeze({
 status:'NEEDS_REVIEW',reason,environment:'DEV',projectId:PROJECT,
 sourceFormId:FORM,syntheticOnly:true,containsRealGuardianData:false,
 initialNewSpendBudgetKrw:0,providerSourceAuthenticated:false,
 termsDisplayedAtSubmissionVerified:false,archiveLegallyImmutable:false,
 independentBackupVerified:false,contractSignedVerified:false,
 erpApproved:false,paymentEligible:false,passIssuable:false,
 deploymentAllowed:false,...more
});
const valid=o=>o&&o.mode==='SYNTHETIC_ONLY'&&o.formId===FORM&&
 typeof o.root==='string'&&o.root.length>0&&o.root.length<2048&&
 typeof o.fixtureId==='string'&&ID.test(o.fixtureId);
const options=(o={})=>({mode:'SYNTHETIC_ONLY',formId:FORM,...o});
async function verifySyntheticLocalArchive(input={}){
 const o=options(input);
 if(!valid(o))return deny('DEV_SYNTHETIC_ARCHIVE_INPUT_REJECTED');
 try{
  const base=await fs.realpath(o.root),folder=path.join(base,o.fixtureId);
  if(!privateMode(await fs.lstat(base)))return deny('DEV_SYNTHETIC_ARCHIVE_ACCESS_UNSAFE');
  const dir=await fs.lstat(folder);
  if(!dir.isDirectory()||dir.isSymbolicLink())
   return deny('DEV_SYNTHETIC_ARCHIVE_NOT_REGULAR');
  if(!privateMode(dir))return deny('DEV_SYNTHETIC_ARCHIVE_ACCESS_UNSAFE');
  const names=Object.keys(fileLimits);
  for(const name of names){
   const stat=await fs.lstat(path.join(folder,name));
   if(!stat.isFile()||stat.isSymbolicLink())
    return deny('DEV_SYNTHETIC_ARCHIVE_NOT_REGULAR');
   if(!privateMode(stat))return deny('DEV_SYNTHETIC_ARCHIVE_ACCESS_UNSAFE');
   if(stat.size>fileLimits[name])return deny('DEV_SYNTHETIC_ARCHIVE_SIZE_INVALID');
  }
  const [terms,signature,receiptFile]=await Promise.all(names.map(n=>
   fs.readFile(path.join(folder,n))));
  if(terms.length>100000||signature.length>100000||receiptFile.length>8192)
   return deny('DEV_SYNTHETIC_ARCHIVE_SIZE_INVALID');
  let receipt;
  try{receipt=JSON.parse(receiptFile.toString('utf8'));}catch(_){
   return deny('DEV_SYNTHETIC_ARCHIVE_RECEIPT_INVALID');
  }
  if(!receipt||receipt.kind!=='MUNGDERLAND_SYNTHETIC_DEV_V1'||
   receipt.formId!==FORM||receipt.fixtureId!==o.fixtureId||
   receipt.contractVersion!=='1.1'||receipt.effectiveDate!=='2026-12-07')
   return deny('DEV_SYNTHETIC_ARCHIVE_RECEIPT_INVALID');
  const ok=terms.equals(CONTRACT)&&signature.equals(PNG)&&
   receiptFile.equals(receiptBytes(o.fixtureId));
  return deny(ok?'DEV_SYNTHETIC_FILES_REREAD_MATCH_ONLY':
   'DEV_SYNTHETIC_ARCHIVE_TAMPER_DETECTED',{
    syntheticFilesRereadAndMatched:ok,evidenceFileCount:3,
    noRealSubmissionInvolved:true
   });
 }catch(_){return deny('DEV_SYNTHETIC_ARCHIVE_IO_FAILURE');}
}
async function writeSyntheticLocalArchive(input={}){
 const o=options(input);
 if(!valid(o))return deny('DEV_SYNTHETIC_ARCHIVE_INPUT_REJECTED',{writes:0});
 let temp=null;
 try{
  const base=await fs.realpath(o.root),baseStat=await fs.lstat(base);
  if(!baseStat.isDirectory()||baseStat.isSymbolicLink())
   return deny('DEV_SYNTHETIC_ARCHIVE_BASE_INVALID',{writes:0});
  if(!privateMode(baseStat))return deny('DEV_SYNTHETIC_ARCHIVE_ACCESS_UNSAFE',{writes:0});
  const target=path.join(base,o.fixtureId);
  try{await fs.lstat(target);
   return deny('DEV_SYNTHETIC_ARCHIVE_DUPLICATE',{writes:0});
  }catch(e){if(e.code!=='ENOENT')throw e;}
  temp=await fs.mkdtemp(path.join(base,'.mungderland-dev-stage-'));
  await fs.chmod(temp,0o700);
  const bytes=[
   ['contract.synthetic.txt',CONTRACT],['signature.synthetic.png',PNG],
   ['receipt.json',receiptBytes(o.fixtureId)]
  ];
  for(const [name,data] of bytes){
   const file=await fs.open(path.join(temp,name),'wx',0o600);
   try{await file.writeFile(data);await file.sync();}
   finally{await file.close();}
  }
  try{await fs.lstat(target);
   return deny('DEV_SYNTHETIC_ARCHIVE_DUPLICATE',{writes:0});
  }catch(e){if(e.code!=='ENOENT')throw e;}
  try{await fs.rename(temp,target);}
  catch(error){
   if(['EEXIST','ENOTEMPTY'].includes(error.code))
    return deny('DEV_SYNTHETIC_ARCHIVE_DUPLICATE',{writes:0});
   throw error;
  }
  temp=null;
  const checked=await verifySyntheticLocalArchive(o);
  if(checked.syntheticFilesRereadAndMatched!==true)
   return deny('DEV_SYNTHETIC_ARCHIVE_PUBLISHED_NEEDS_REVIEW',{syntheticFileWriteCount:3});
  return deny('DEV_SYNTHETIC_ARCHIVE_CREATED_TEST_ONLY',{
   syntheticFileWriteCount:3,
   syntheticFilesRereadAndMatched:checked.syntheticFilesRereadAndMatched===true,
   noRealSubmissionInvolved:true
  });
 }catch(_){return deny('DEV_SYNTHETIC_ARCHIVE_IO_FAILURE');}
 finally{if(temp)await fs.rm(temp,{recursive:true,force:true}).catch(()=>{});}
}
// The fixture format has exactly one accepted byte representation per ID.
async function restoreSyntheticLocalArchive({backupRoot,root,fixtureId}={}){
 const source=await verifySyntheticLocalArchive({root:backupRoot,fixtureId});
 if(source.syntheticFilesRereadAndMatched!==true)
  return deny('DEV_SYNTHETIC_BACKUP_UNVERIFIED',{writes:0});
 return writeSyntheticLocalArchive({root,fixtureId});
}

function planSyntheticContractRetention({terminationDate,retentionDays}={}){
 if(typeof terminationDate!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(terminationDate)||
    !Number.isSafeInteger(retentionDays)||retentionDays<=0||retentionDays>36525)
  return deny('DEV_SYNTHETIC_RETENTION_INPUT_UNVERIFIED');
 const end=Date.parse(terminationDate+'T00:00:00Z');
 if(!Number.isFinite(end)||new Date(end).toISOString().slice(0,10)!==terminationDate)
  return deny('DEV_SYNTHETIC_RETENTION_INPUT_UNVERIFIED');
 const retainUntil=new Date(end+retentionDays*86400000).toISOString().split('T')[0];
 return deny('DEV_SYNTHETIC_RETENTION_PLAN_ONLY',{retainUntil,automaticDeletionAllowed:false});
}

module.exports={FORM,PROJECT,CONTRACT,PNG,restoreSyntheticLocalArchive,planSyntheticContractRetention,
 writeSyntheticLocalArchive,verifySyntheticLocalArchive};