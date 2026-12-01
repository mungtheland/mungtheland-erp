'use strict';
// DEV-only composition root. Never exposes tokens or issues payment approvals.
const {createDevIntakeLinkService}=require('./tally-payment-intake-link-token');
const {createDevLinkTokenGenerator}=require('./tally-payment-intake-token-crypto');
const {createDevUniqueIntakeTokenStore}=require('./tally-payment-intake-unique-store');
function createDevIntakeLinkRuntime({privateDirectory,authenticate,allowedSubjectIds,verifyIntakeSubmission}={}){
 if(typeof authenticate!=='function')throw Error('TRUSTED_AUTHENTICATOR_REQUIRED');
 const store=createDevUniqueIntakeTokenStore({directory:privateDirectory});
 return createDevIntakeLinkService({
  generateToken:createDevLinkTokenGenerator(),
  storeTokenOnce:store.storeTokenOnce,
  lookupToken:store.lookupToken,
  authenticate,allowedSubjectIds,verifyIntakeSubmission
 });
}
module.exports={createDevIntakeLinkRuntime};
