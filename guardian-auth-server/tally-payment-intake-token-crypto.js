'use strict';
// Server-only cryptographic token generator for DEV intake linkage.
// 32 random bytes = 256 bits of entropy; base64url has no PII.
const {randomBytes}=require('node:crypto');
function createDevLinkTokenGenerator(){
 return async function generateToken(){
  return randomBytes(32).toString('base64url');
 };
}
module.exports={createDevLinkTokenGenerator};
