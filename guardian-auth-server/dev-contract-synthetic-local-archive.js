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
  const dir=await fs.lstat(folder);
  if(!dir.isDirectory()||dir.isSymbolicLink())
   return deny('DEV_SYNTHETIC_ARCHIVE_NOT_REGULAR');
  const names=['contract.synthetic.txt','signature.synthetic.png','receipt.json'];
  for(const name of names){
   const stat=await fs.lstat(path.join(folder,name));
   if(!stat.isFile()||stat.isSymbolicLink())
    return deny('DEV_SYNTHETIC_ARCHIVE_NOT_REGULAR');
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
   receipt.contractSha256===digest(terms)&&
   receipt.signatureSha256===digest(signature);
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
  const target=path.join(base,o.fixtureId);
  try{await fs.lstat(target);
   return deny('DEV_SYNTHETIC_ARCHIVE_DUPLICATE',{writes:0});
  }catch(e){if(e.code!=='ENOENT')throw e;}
  temp=await fs.mkdtemp(path.join(base,'.mungderland-dev-stage-'));
  await fs.chmod(temp,0o700);
  const receipt={
   kind:'MUNGDERLAND_SYNTHETIC_DEV_V1',formId:FORM,fixtureId:o.fixtureId,
   contractVersion:'1.1',effectiveDate:'2026-12-07',
   contractSha256:digest(CONTRACT),signatureSha256:digest(PNG),
   providerAuthenticated:false,legalEvidence:false
  };
  const bytes=[
   ['contract.synthetic.txt',CONTRACT],['signature.synthetic.png',PNG],
   ['receipt.json',Buffer.from(JSON.stringify(receipt)+'\n')]
  ];
  for(const [name,data] of bytes)
   await fs.writeFile(path.join(temp,name),data,{flag:'wx',mode:0o600});
  try{await fs.lstat(target);
   return deny('DEV_SYNTHETIC_ARCHIVE_DUPLICATE',{writes:0});
  }catch(e){if(e.code!=='ENOENT')throw e;}
  await fs.rename(temp,target);temp=null;
  const checked=await verifySyntheticLocalArchive(o);
  return deny('DEV_SYNTHETIC_ARCHIVE_CREATED_TEST_ONLY',{
   syntheticFileWriteCount:3,
   syntheticFilesRereadAndMatched:checked.syntheticFilesRereadAndMatched===true,
   noRealSubmissionInvolved:true
  });
 }catch(_){return deny('DEV_SYNTHETIC_ARCHIVE_IO_FAILURE');}
 finally{if(temp)await fs.rm(temp,{recursive:true,force:true}).catch(()=>{});}
}
module.exports={FORM,PROJECT,CONTRACT,PNG,
 writeSyntheticLocalArchive,verifySyntheticLocalArchive};