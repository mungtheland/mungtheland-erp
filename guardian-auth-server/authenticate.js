'use strict';
const AUTH_FAILURE_CODES=Object.freeze([
 'AUTH_TOKEN_FORMAT_INVALID','AUTH_TOKEN_EXPIRED','AUTH_TOKEN_REVOKED','AUTH_ACCOUNT_DISABLED',
 'AUTH_PROVIDER_UNAVAILABLE','AUTH_TOKEN_INVALID','AUTH_TOKEN_VERIFICATION_FAILED',
 'TOKEN_PROJECT_MISMATCH','TOKEN_ISSUER_MISMATCH','TOKEN_SUBJECT_INVALID','EMAIL_NOT_VERIFIED',
 'TOKEN_EMAIL_MISSING','AUTH_PROVIDER_NOT_ALLOWED','ACCOUNT_STORE_UNAVAILABLE','ACCOUNT_NOT_FOUND',
 'ACCOUNT_INACTIVE','ACCOUNT_MAPPING_INVALID','ACCOUNT_EMAIL_MISMATCH','PARTNER_UID_NOT_ALLOWLISTED',
 'PARTNER_ACCOUNT_NOT_FOUND','PARTNER_ACCOUNT_DISABLED','PARTNER_ACCOUNT_EMAIL_UNVERIFIED',
 'PARTNER_ACCOUNT_EMAIL_MISSING','PARTNER_ACCOUNT_LOOKUP_UNAVAILABLE','PARTNER_ACCOUNT_LOOKUP_FAILED',
 'PARTNER_ACCOUNT_MAPPING_INVALID','PARTNER_AUTH_NOT_CONFIGURED','CO_OWNER_PERMISSION_REQUIRED','AUTH_TOKEN_REQUIRED',
 'AUTH_REQUEST_FORMAT_INVALID',
 'AUTH_SERVER_PERMISSION_DENIED','AUTH_SERVER_SCOPE_INSUFFICIENT','AUTH_SERVER_API_DISABLED',
 'AUTH_IDENTITY_TOOLKIT_API_DISABLED','AUTH_SERVER_API_DISABLED_UNKNOWN',
 'AUTH_SERVER_CREDENTIALS_UNAVAILABLE','AUTH_SERVER_PROJECT_NOT_FOUND','AUTH_BACKEND_TIMEOUT',
 'AUTH_BACKEND_UNAVAILABLE','AUTH_BACKEND_ERROR','AUTHENTICATION_FAILED'
]);
const AUTH_FAILURE_CODE_SET=new Set(AUTH_FAILURE_CODES);
function isSafeAuthFailureCode(code){return typeof code==='string'&&AUTH_FAILURE_CODE_SET.has(code);}
function authFailure(code,message='Authentication failed'){
 return Object.assign(Error(message),{code:isSafeAuthFailureCode(code)?code:'AUTHENTICATION_FAILED'});
}
function adminAuthReason(error){
 const responseData=error?.httpResponse?.data;
 const details=responseData&&typeof responseData==='object'?responseData.error?.details:null;
 if(!Array.isArray(details))return null;
 for(const detail of details.slice(0,20)){
  const reason=detail&&typeof detail==='object'?detail.reason:null;
  if(reason==='SERVICE_DISABLED'){
   const service=detail?.metadata&&typeof detail.metadata==='object'?detail.metadata.service:null;
   // Firebase Admin's checkRevoked=true path calls accounts:lookup on
   // identitytoolkit.googleapis.com. Never label another/unknown service as
   // Identity Toolkit being disabled.
   return service==='identitytoolkit.googleapis.com'
    ?'AUTH_IDENTITY_TOOLKIT_API_DISABLED':'AUTH_SERVER_API_DISABLED_UNKNOWN';
  }
  if(reason==='ACCESS_TOKEN_SCOPE_INSUFFICIENT')return 'AUTH_SERVER_SCOPE_INSUFFICIENT';
  if(reason==='IAM_PERMISSION_DENIED')return 'AUTH_SERVER_PERMISSION_DENIED';
 }
 return null;
}
function tokenClaimFailure(error){
 const message=typeof error?.message==='string'?error.message:'';
 if(/(?:incorrect|invalid)\s+["']?aud(?:ience)?["']?|["']aud["']\s*\(audience\)\s*claim/i.test(message))
  return 'TOKEN_PROJECT_MISMATCH';
 if(/(?:incorrect|invalid)\s+["']?iss(?:uer)?["']?|["']iss["']\s*\(issuer\)\s*claim/i.test(message))
  return 'TOKEN_ISSUER_MISMATCH';
 return null;
}
function tokenVerificationFailure(error){
 const reason=adminAuthReason(error);
 if(reason)return reason;
 const code=error&&error.code;
 if(isSafeAuthFailureCode(code))return code;
 if(code==='auth/id-token-expired')return 'AUTH_TOKEN_EXPIRED';
 if(code==='auth/id-token-revoked')return 'AUTH_TOKEN_REVOKED';
 if(code==='auth/user-disabled')return 'AUTH_ACCOUNT_DISABLED';
 if(code==='auth/user-not-found')return 'ACCOUNT_NOT_FOUND';
 if(code==='auth/insufficient-permission'||code==='app/insufficient-permission')return 'AUTH_SERVER_PERMISSION_DENIED';
 if(code==='auth/invalid-credential'||code==='app/invalid-credential')return 'AUTH_SERVER_CREDENTIALS_UNAVAILABLE';
 if(code==='auth/project-not-found'||code==='app/project-not-found')return 'AUTH_SERVER_PROJECT_NOT_FOUND';
 if(code==='app/network-timeout'||code==='auth/network-timeout')return 'AUTH_BACKEND_TIMEOUT';
 if(code==='auth/network-request-failed'||code==='app/network-error')return 'AUTH_BACKEND_UNAVAILABLE';
 if(code==='auth/internal-error'||code==='app/internal-error')return 'AUTH_BACKEND_ERROR';
 if(code==='auth/argument-error'||code==='auth/invalid-argument')return tokenClaimFailure(error)||'AUTH_TOKEN_INVALID';
 if(code==='auth/invalid-id-token')return 'AUTH_TOKEN_INVALID';
 return 'AUTH_TOKEN_VERIFICATION_FAILED';
}
/**
 * Server-side Firebase Authentication adapter (not an HTTP endpoint).
 * Requires firebase-admin on a trusted Node.js server. Never ship this file
 * or Admin SDK credentials to browser/Apps Script client code.
 *
 * accountStore.findByFirebaseUid(uid) must return a trusted, server-maintained
 * mapping: {customerId, status:'active', email}. It must NOT use client input.
 */
function createGuardianAuthenticator({firebaseAuth,accountStore,projectId,onDiagnostic}){
 const diagnostic=code=>{if(typeof onDiagnostic==='function')try{onDiagnostic(code);}catch(_){/* diagnostics must not change auth */}};
 if(!firebaseAuth||typeof firebaseAuth.verifyIdToken!=='function')throw Error('Firebase verifier required');
 if(!accountStore||typeof accountStore.findByFirebaseUid!=='function')throw Error('Account mapping store required');
 if(typeof projectId!=='string'||!projectId.trim())throw Error('Firebase project ID required');
 return async function authenticateGuardian(idToken){
  if(typeof idToken!=='string'||idToken.length<100||idToken.length>8192){diagnostic('AUTH_TOKEN_FORMAT_INVALID');throw authFailure('AUTH_TOKEN_FORMAT_INVALID');}
  let claims;
  try{claims=await firebaseAuth.verifyIdToken(idToken,true);}catch(error){
   // Only an allowlisted category is exposed; raw Firebase errors are never logged or returned.
   const code=tokenVerificationFailure(error);
   diagnostic(code);
   throw authFailure(code);
  }
  if(!claims){diagnostic('AUTH_TOKEN_INVALID');throw authFailure('AUTH_TOKEN_INVALID');}
  if(claims.aud!==projectId){diagnostic('TOKEN_PROJECT_MISMATCH');throw authFailure('TOKEN_PROJECT_MISMATCH');}
  if(claims.iss!==`https://securetoken.google.com/${projectId}`){diagnostic('TOKEN_ISSUER_MISMATCH');throw authFailure('TOKEN_ISSUER_MISMATCH');}
  if(!claims.sub||claims.sub!==claims.uid){diagnostic('TOKEN_SUBJECT_INVALID');throw authFailure('TOKEN_SUBJECT_INVALID');}
  if(claims.email_verified!==true){diagnostic('EMAIL_NOT_VERIFIED');throw authFailure('EMAIL_NOT_VERIFIED');}
  if(!claims.email){diagnostic('TOKEN_EMAIL_MISSING');throw authFailure('TOKEN_EMAIL_MISSING');}
  if(!Number.isFinite(claims.exp)){diagnostic('AUTH_TOKEN_INVALID');throw authFailure('AUTH_TOKEN_INVALID');}
  if(claims.exp*1000<=Date.now()){diagnostic('AUTH_TOKEN_EXPIRED');throw authFailure('AUTH_TOKEN_EXPIRED');}
  if(claims.firebase?.sign_in_provider==='anonymous'){diagnostic('AUTH_PROVIDER_NOT_ALLOWED');throw authFailure('AUTH_PROVIDER_NOT_ALLOWED');}
  let account;
  try{account=await accountStore.findByFirebaseUid(claims.uid);}catch(error){
   const code=isSafeAuthFailureCode(error?.code)?error.code:'ACCOUNT_STORE_UNAVAILABLE';
   diagnostic(code);throw authFailure(code);
  }
  if(!account){diagnostic('ACCOUNT_NOT_FOUND');throw authFailure('ACCOUNT_NOT_FOUND');}
  if(account.status!=='active'){diagnostic('ACCOUNT_INACTIVE');throw authFailure('ACCOUNT_INACTIVE');}
  if(!account.customerId){diagnostic('ACCOUNT_MAPPING_INVALID');throw authFailure('ACCOUNT_MAPPING_INVALID');}
  if(String(account.email).toLowerCase()!==String(claims.email).toLowerCase()){
   diagnostic('ACCOUNT_EMAIL_MISMATCH');throw authFailure('ACCOUNT_EMAIL_MISMATCH');
  }
  return Object.freeze({customerId:String(account.customerId),firebaseUid:claims.uid,role:'guardian'});
 };
}
module.exports={createGuardianAuthenticator,isSafeAuthFailureCode,authFailure};
