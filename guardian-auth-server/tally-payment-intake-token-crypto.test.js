'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createDevLinkTokenGenerator}=require('./tally-payment-intake-token-crypto');
test('cryptographic generator produces 256-bit base64url tokens',async()=>{
 const generate=createDevLinkTokenGenerator();
 const tokens=await Promise.all(Array.from({length:100},()=>generate()));
 assert.equal(new Set(tokens).size,100);
 for(const token of tokens){
  assert.match(token,/^[A-Za-z0-9_-]{43}$/);
  assert.equal(Buffer.from(token,'base64url').length,32);
 }
});
