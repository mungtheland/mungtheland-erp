'use strict';
// DEV-only single-host intake-unique persistent token store.
// A reservation file is acquired with O_EXCL before the token record is written.
// A crash between the two steps fails closed and requires manual recovery.
const fs=require('node:fs/promises');
const path=require('node:path');
const {createHash}=require('node:crypto');
const TOKEN=/^[A-Za-z0-9_-]{22,128}$/;
const ID=/^[A-Za-z0-9._:-]{1,160}$/;
const digest=x=>createHash('sha256').update(x).digest('hex');
function createDevUniqueIntakeTokenStore({directory}={}){
 if(typeof directory!=='string'||!path.isAbsolute(directory))throw Error('ABSOLUTE_PRIVATE_DEV_DIRECTORY_REQUIRED');
 const tokenFile=t=>path.join(directory,'token-'+digest(t)+'.json');
 const intakeFile=i=>path.join(directory,'intake-'+digest(i)+'.json');
 async function safeDir(){
  const s=await fs.lstat(directory);
  // Windows NTFS permissions are ACL-based: fs.stat().mode is not a POSIX ACL check.
  // Require a real directory (lstat rejects symlinks); restrict access to the
  // DEV directory via Windows ACLs at deployment. POSIX retains mode 0700.
  return s.isDirectory()&&(process.platform==='win32'||(s.mode&0o077)===0);
 }
 async function writeExclusive(file,body){
  const h=await fs.open(file,'wx',0o600);
  try{await h.writeFile(JSON.stringify(body),'utf8');await h.sync();}
  finally{await h.close();}
 }
 return Object.freeze({
  async storeTokenOnce({token,intakeSubmissionId,environment}={}){
   if(!TOKEN.test(token||'')||!ID.test(intakeSubmissionId||'')||environment!=='DEV')return false;
   try{
    if(!await safeDir())return false;
    // One reservation per intake submission. Never delete on partial failure.
    await writeExclusive(intakeFile(intakeSubmissionId),{tokenHash:digest(token),intakeSubmissionId,environment:'DEV',version:1});
    await writeExclusive(tokenFile(token),{tokenHash:digest(token),intakeSubmissionId,environment:'DEV',revoked:false,version:1});
    return true;
   }catch(_){return false;}
  },
  async lookupToken(token){
   if(!TOKEN.test(token||''))return null;
   try{
    if(!await safeDir())return null;
    const record=JSON.parse(await fs.readFile(tokenFile(token),'utf8'));
    if(record.tokenHash!==digest(token)||record.environment!=='DEV'||record.revoked!==false||
      record.version!==1||!ID.test(record.intakeSubmissionId||''))return null;
    const reservation=JSON.parse(await fs.readFile(intakeFile(record.intakeSubmissionId),'utf8'));
    if(reservation.tokenHash!==digest(token)||reservation.intakeSubmissionId!==record.intakeSubmissionId||
      reservation.environment!=='DEV'||reservation.version!==1)return null;
    return {token,intakeSubmissionId:record.intakeSubmissionId,environment:'DEV',revoked:false};
   }catch(_){return null;}
  }
 });
}
module.exports={createDevUniqueIntakeTokenStore};
