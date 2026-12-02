'use strict';

const {createHash}=require('node:crypto');
const {buildApprovedPricePlan,PAYMENT_METHODS}=require('./partner-payment-security');
const {validPartnerSubjectIds}=require('./partner-payment-authenticate');
const {DEFAULT_CONTRACT_TARGET}=require('./admission-intake');

const ID=/^[A-Za-z0-9._:-]{1,120}$/;
const MAX_COPY_BYTES=5*1024*1024;
const validId=value=>typeof value==='string'&&ID.test(value);
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
const contractChecks=['termsAndVersion','requiredConsents','signerAndIdentity','signedCopy'];
const hasChecks=value=>value&&Object.keys(value).length===contractChecks.length&&
 contractChecks.every(key=>Object.hasOwn(value,key)&&value[key]===true);
const blocked=reason=>({status:'BLOCKED',reason,passIssued:false});

function createManualOpeningReview({ledger,authenticate,partnerSubjectIds,readApplication,readRestrictedCopy,
 readPricing,now=()=>new Date().toISOString()}={}){
 if(!validPartnerSubjectIds(partnerSubjectIds)||
    ![authenticate,readApplication,readRestrictedCopy,readPricing,now].every(port=>typeof port==='function')||
    ledger?.kind!=='LOCAL_MANUAL_OPENING_REVIEW')
  throw Error('MANUAL_OPENING_TRUSTED_PORTS_REQUIRED');
 const allowed=new Set(partnerSubjectIds);
 async function authorize(token,applicationId){
  if(typeof token!=='string'||!token||!validId(applicationId))return blocked('REQUEST_INVALID');
  let actor;
  try{actor=await authenticate(token);}catch(_){return blocked('CO_OWNER_REQUIRED');}
  if(actor?.verified!==true||actor.status!=='active'||actor.role!=='co-owner'||!allowed.has(actor.subjectId))
   return blocked('CO_OWNER_REQUIRED');
  const application=await readApplication(applicationId);
  if(application?.applicationId!==applicationId||application.status!=='APPROVED'||
     application.identityCheck!=='MATCHED'||!validId(application.dogId))
   return blocked('APPROVED_APPLICATION_AND_IDENTITY_REQUIRED');
  return {actor:actor.subjectId,dogId:application.dogId};
 }
 return Object.freeze({
  async confirmContract(token,{applicationId,copyRef,checks}={}){
   if(!validId(copyRef))return blocked('RESTRICTED_COPY_REFERENCE_REQUIRED');
   if(!hasChecks(checks))return blocked('MANUAL_CONTRACT_CHECKS_REQUIRED');
   try{
    const access=await authorize(token,applicationId);
    if(access.status)return access;
    // The copy port resolves a server-owned, restricted reference already
    // reviewed by the operator. It never interprets raw form submissions.
    const copy=await readRestrictedCopy(copyRef);
    const bytes=copy?.bytes;
    if(copy?.applicationId!==applicationId||copy.copyRef!==copyRef||
       copy.version!==DEFAULT_CONTRACT_TARGET.version||
       copy.effectiveDate!==DEFAULT_CONTRACT_TARGET.effectiveDate||
       copy.restrictionVerified!==true||copy.mimeType!=='application/pdf'||
       !Buffer.isBuffer(bytes)||bytes.length>MAX_COPY_BYTES||
       !bytes.subarray(0,5).equals(Buffer.from('%PDF-'))||
       !bytes.subarray(-64).toString('latin1').trimEnd().endsWith('%%EOF'))
     return blocked('RESTRICTED_CONTRACT_COPY_UNVERIFIED');
    const reviewedAt=now();
    if(!Number.isFinite(Date.parse(reviewedAt))||
       Date.parse(reviewedAt)<Date.parse(copy.effectiveDate+'T00:00:00+09:00'))
     return blocked('CONTRACT_EFFECTIVE_DATE_PENDING');
    return ledger.saveContract({applicationId,...access,copyRef,bytes,copySha256:sha256(bytes),
     version:copy.version,reviewedAt,checks:contractChecks});
   }catch(_){return blocked('CONTRACT_REVIEW_OUTCOME_UNCERTAIN');}
  },

  async confirmPayment(token,{applicationId,method,reference,amount,independentSource}={}){
   // Opaque receipt reference only. Do not take card/account numbers or screenshots.
   if(!PAYMENT_METHODS.has(method)||
      independentSource!==(method==='BANK_TRANSFER'?'BANK_STATEMENT':'CARD_TERMINAL_RECORD')||!validId(reference)||/(?:\d[._:-]?){9}\d/.test(reference)||
      !Number.isSafeInteger(amount)||amount<=0)
    return blocked('INDEPENDENT_RECEIPT_REFERENCE_REQUIRED');
   try{
    const access=await authorize(token,applicationId);
    if(access.status)return access;
    if(!ledger.hasContract(applicationId,access.dogId))return blocked('MANUAL_CONTRACT_CONFIRMATION_REQUIRED');
    const pricing=buildApprovedPricePlan(await readPricing(applicationId));
    if(pricing.status!=='PLAN_ONLY'||amount!==pricing.pricing.approvedAmount)
     return blocked('APPROVED_AMOUNT_MISMATCH');
    const reviewedAt=now();
    if(!Number.isFinite(Date.parse(reviewedAt)))return blocked('REVIEW_CLOCK_UNAVAILABLE');
    return ledger.savePayment({applicationId,...access,method,reference:reference.toUpperCase(),amount,reviewedAt,independentSource,
     pricing:pricing.pricing});
   }catch(_){return blocked('PAYMENT_REVIEW_OUTCOME_UNCERTAIN');}
  }
 });
}

module.exports={createManualOpeningReview};
