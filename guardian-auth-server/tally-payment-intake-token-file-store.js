'use strict';
// DEV-only single-host durable token store. Server-local private directory required.
// Not suitable for multi-instance deployments or shared/network filesystems.
const fs=require('node:fs/promises');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {execFileSync}=require('node:child_process');
const TOKEN=/^[A-Za-z0-9_-]{22,128}$/;
const ID=/^[A-Za-z0-9._:-]{1,160}$/;

function hasPrivateWindowsAcl(directory){
 // Fail closed. chmod(0700) is not evidence of privacy on Windows.
 // Only explicit ACEs for the current user, SYSTEM and Administrators are allowed.
 const quoted=directory.replace(/'/g,"''");
 const script=[
  "$ErrorActionPreference='Stop'",
  "$p='"+quoted+"'",
  "$acl=Get-Acl -LiteralPath $p",
  "if(-not $acl.AreAccessRulesProtected){'FAIL';exit}",
  "$me=[System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value",
  "$allowed=@($me,'S-1-5-18','S-1-5-32-544')",
  "$rules=$acl.GetAccessRules($true,$true,[System.Security.Principal.SecurityIdentifier])",
  "$ok=$false",
  "foreach($r in $rules){",
  " if($r.IsInherited -or $r.AccessControlType -ne [System.Security.AccessControl.AccessControlType]::Allow -or $allowed -notcontains $r.IdentityReference.Value){'FAIL';exit}",
  " if($r.IdentityReference.Value -eq $me -and ($r.FileSystemRights -band [System.Security.AccessControl.FileSystemRights]::WriteData)){$ok=$true}",
  "}",
  "if($ok){'PASS'}else{'FAIL'}"
 ].join(';');
 try{
  const encoded=Buffer.from(script,'utf16le').toString('base64');
  return execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-EncodedCommand',encoded],
   {encoding:'utf8',windowsHide:true,timeout:8000,maxBuffer:8192}).trim()==='PASS';
 }catch(_){return false;}
}
async function isPrivateDirectory(directory){
 try{
  const stat=await fs.lstat(directory);
  if(!stat.isDirectory()||stat.isSymbolicLink())return false;
  if(process.platform==='win32')return hasPrivateWindowsAcl(directory);
  return (stat.mode&0o077)===0;
 }catch(_){return false;}
}

function createDevFileTokenStore({directory}={}){
 if(typeof directory!=='string'||!path.isAbsolute(directory))throw Error('ABSOLUTE_PRIVATE_DEV_DIRECTORY_REQUIRED');
 const filename=token=>path.join(directory,createHash('sha256').update(token).digest('hex')+'.json');
 return Object.freeze({
  async storeTokenOnce({token,intakeSubmissionId,environment}={}){
   if(!TOKEN.test(token||'')||!ID.test(intakeSubmissionId||'')||environment!=='DEV')return false;
   let handle;
   try{
    // Must be provisioned by an operator with restrictive permissions.
    if(!await isPrivateDirectory(directory))return false;
    handle=await fs.open(filename(token),'wx',0o600);
    const body=JSON.stringify({tokenHash:createHash('sha256').update(token).digest('hex'),
      intakeSubmissionId,environment:'DEV',revoked:false,version:1});
    await handle.writeFile(body,'utf8');await handle.sync();await handle.close();handle=null;
    return true;
   }catch(_){
    if(handle){await handle.close().catch(()=>{});}
    // If a write failed, never delete a possibly committed file: manual review.
    return false;
   }
  },
  async lookupToken(token){
   if(!TOKEN.test(token||''))return null;
   try{
    if(!await isPrivateDirectory(directory))return null;
    const data=await fs.readFile(filename(token),'utf8');
    const record=JSON.parse(data);
    if(record.tokenHash!==createHash('sha256').update(token).digest('hex')||
       record.environment!=='DEV'||!ID.test(record.intakeSubmissionId||'')||
       record.revoked!==false||record.version!==1)return null;
    return {token,intakeSubmissionId:record.intakeSubmissionId,environment:'DEV',revoked:false};
   }catch(_){return null;}
  }
 });
}
module.exports={createDevFileTokenStore};
