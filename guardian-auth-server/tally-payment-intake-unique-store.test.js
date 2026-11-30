'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {createDevUniqueIntakeTokenStore}=require('./tally-payment-intake-unique-store');
const tokenA='abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG';
const tokenB='ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789abcdefg';
async function fixture(fn){
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'mung-unique-'));await fs.chmod(dir,0o700);
 try{await fn(createDevUniqueIntakeTokenStore({directory:dir}),dir);}
 finally{await fs.rm(dir,{recursive:true,force:true});}
}
test('same intake cannot be issued different tokens concurrently',()=>fixture(async store=>{
 const results=await Promise.all([tokenA,tokenB].map(token=>store.storeTokenOnce({token,intakeSubmissionId:'intake-1',environment:'DEV'})));
 assert.equal(results.filter(Boolean).length,1);
 assert.equal([await store.lookupToken(tokenA),await store.lookupToken(tokenB)].filter(Boolean).length,1);
}));
test('duplicate token cannot be reused for another intake',()=>fixture(async store=>{
 assert.equal(await store.storeTokenOnce({token:tokenA,intakeSubmissionId:'intake-1',environment:'DEV'}),true);
 assert.equal(await store.storeTokenOnce({token:tokenA,intakeSubmissionId:'intake-2',environment:'DEV'}),false);
 assert.equal(await store.lookupToken(tokenA).then(x=>x?.intakeSubmissionId),'intake-1');
}));
test('partial reservation never resolves and blocks reissue',()=>fixture(async(store,dir)=>{
 const crypto=require('node:crypto');
 const hash=crypto.createHash('sha256').update('intake-1').digest('hex');
 await fs.writeFile(path.join(dir,'intake-'+hash+'.json'),'{}',{flag:'wx',mode:0o600});
 assert.equal(await store.storeTokenOnce({token:tokenA,intakeSubmissionId:'intake-1',environment:'DEV'}),false);
 assert.equal(await store.lookupToken(tokenA),null);
}));
test('restart retains matching token and intake reservation',()=>fixture(async(store,dir)=>{
 assert.equal(await store.storeTokenOnce({token:tokenA,intakeSubmissionId:'intake-1',environment:'DEV'}),true);
 const restarted=createDevUniqueIntakeTokenStore({directory:dir});
 assert.equal((await restarted.lookupToken(tokenA)).intakeSubmissionId,'intake-1');
}));
