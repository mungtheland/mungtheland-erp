'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
function icacls(root,...args){execFileSync('icacls.exe',[root,...args],{windowsHide:true,stdio:'pipe'});}
function secureWindowsFixture(root){
 const sid=execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command','[System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value'],{encoding:'utf8',windowsHide:true}).trim();
 icacls(root,'/inheritance:r');
 icacls(root,'/grant:r',`*${sid}:(OI)(CI)F`,'*S-1-5-18:(OI)(CI)F','*S-1-5-32-544:(OI)(CI)F');
}

const {createDevFileTokenStore}=require('./tally-payment-intake-token-file-store');
const token='abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG';
async function fixture(fn){
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'mung-dev-token-'));
 if(process.platform==='win32')secureWindowsFixture(root);
 else await fs.chmod(root,0o700);
 try{return await fn(createDevFileTokenStore({directory:root}),root);}
 finally{await fs.rm(root,{recursive:true,force:true});}
}
test('persists and retrieves after creating a new store instance',()=>fixture(async(store,root)=>{
 assert.equal(await store.storeTokenOnce({token,intakeSubmissionId:'intake-001',environment:'DEV'}),true);
 const restarted=createDevFileTokenStore({directory:root});
 assert.equal((await restarted.lookupToken(token)).intakeSubmissionId,'intake-001');
}));
test('concurrent duplicate token issuance writes exactly once',()=>fixture(async(store)=>{
 const results=await Promise.all(Array.from({length:12},(_,i)=>store.storeTokenOnce({token,intakeSubmissionId:'intake-'+i,environment:'DEV'})));
 assert.equal(results.filter(Boolean).length,1);
}));
test('unknown token fails closed',()=>fixture(async(store)=>{
 assert.equal(await store.lookupToken(token),null);
}));
test('unsafe directory permissions fail closed',()=>fixture(async(store,root)=>{
 if(process.platform==='win32')icacls(root,'/grant','*S-1-5-32-545:(OI)(CI)RX');
 else await fs.chmod(root,0o755);
 assert.equal(await store.storeTokenOnce({token,intakeSubmissionId:'intake-001',environment:'DEV'}),false);
}));
test('wrong environment fails closed',()=>fixture(async(store)=>{
 assert.equal(await store.storeTokenOnce({token,intakeSubmissionId:'intake-001',environment:'PROD'}),false);
}));
