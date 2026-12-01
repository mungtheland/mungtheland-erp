'use strict';
// DEV-only read-only GCS / Firestore recovery classification.
// Deliberately does NOT repair, create, ACK webhooks, or approve contracts.
// A signed provider delivery is required even for diagnostic lookups.
const {createHmac,createHash,timingSafeEqual}=require('node:crypto');
const {createDevTallyWebhookVerifier}=require('./dev-tally-webhook-verifier');
const {PROJECT,INTAKE_FORM_ID,EVENTS,SUBMISSIONS}=
 require('./dev-tally-webhook-replay-ledger');
const {checkDb}=require('./dev-webhook-firebase-readiness');
const HASH=/^[0-9a-f]{64}$/;
const RECEIPT_TYPE='SIGNED_TALLY_CANONICAL_EVENT';
function digest(bytes){return createHash('sha256').update(bytes).digest('hex');}
function hmac(secret,plain){
 return createHmac('sha256',secret).update(plain,'utf8').digest('hex');
}
function equal(a,b){
 return typeof a==='string'&&typeof b==='string'&&
  HASH.test(a)&&HASH.test(b)&&
  timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'));
}
const report=(reason,details={})=>Object.freeze({
 status:'NEEDS_REVIEW',reason,environment:'DEV',
 readOnly:true,writes:0,ackAllowed:false,
 sourceAuthenticated:false,receiptVerified:false,ledgerPairVerified:false,
 automaticReplayAllowed:false,sourceRecordImmutable:false,
 submissionTermsCaptured:false,originalSignedContractArchived:false,
 contractSignedVerified:false,erpApproved:false,paymentEligible:false,
 passIssuable:false,...details
});
function createDevTallyReceiptRecoveryAudit({
 db,receiptPort,signingSecret,ledgerSecret,projectId=PROJECT
}={}){
 if(projectId!==PROJECT||!checkDb(db)||
  typeof db?.runTransaction!=='function'||
  typeof db?.collection!=='function'||
  receiptPort?.kind!=='DEV_CANONICAL_TALLY_DELIVERY_CREATE_ONCE'||
  typeof receiptPort.verifyStored!=='function'||
  typeof ledgerSecret!=='string'||ledgerSecret.length<32||
  ledgerSecret.length>512||ledgerSecret===signingSecret)
  throw Error('DEV_TALLY_RECOVERY_AUDIT_NOT_CONFIGURED');
 const verifier=createDevTallyWebhookVerifier({
  signingSecret,expectedFormId:INTAKE_FORM_ID,projectId:PROJECT
 });
 const secret=Buffer.from(ledgerSecret,'utf8');
 const eventCol=db.collection(EVENTS),submissionCol=db.collection(SUBMISSIONS);
 if(typeof eventCol?.doc!=='function'||typeof submissionCol?.doc!=='function')
  throw Error('DEV_TALLY_RECOVERY_AUDIT_NOT_CONFIGURED');
 async function checkLedger(ref,expected){
  const eventRef=eventCol.doc(ref.eventKey);
  const submissionRef=submissionCol.doc(ref.submissionKey);
  if(eventRef?.path!==EVENTS+'/'+ref.eventKey||
     submissionRef?.path!==SUBMISSIONS+'/'+ref.submissionKey)
   return 'UNKNOWN';
  try{
   const state=await db.runTransaction(async tx=>{
    if(typeof tx?.get!=='function')throw Error('READ_TRANSACTION_REQUIRED');
    const a=await tx.get(eventRef);
    const b=await tx.get(submissionRef);
    if(typeof a?.exists!=='boolean'||typeof b?.exists!=='boolean'||
       a?.ref?.path!==eventRef.path||b?.ref?.path!==submissionRef.path)
     throw Error('INVALID_SNAPSHOT');
    if(a.exists!==b.exists)return 'PARTIAL';
    if(!a.exists)return 'MISSING';
    if(typeof a.data!=='function'||typeof b.data!=='function')
     throw Error('INVALID_DATA_READER');
    const matches=(x,type)=>x?.recordVersion===1&&
     x.environment==='DEV'&&x.sourceFormId===INTAKE_FORM_ID&&
     x.recordType===type&&
     equal(x.eventKey,ref.eventKey)&&
     equal(x.submissionKey,ref.submissionKey)&&
     equal(x.payloadKey,ref.payloadKey)&&
     x.sourceCreatedAt===expected.sourceCreatedAt;
    return matches(a.data(),'EVENT')&&matches(b.data(),'SUBMISSION')?
     'MATCH':'CONFLICT';
   },{readOnly:true});
   return ['MATCH','MISSING','PARTIAL','CONFLICT'].includes(state)?state:'UNKNOWN';
  }catch(_){return 'UNKNOWN';}
 }
 return Object.freeze({async inspect({headers,rawBody}={}){
  const proof=verifier.verify({headers,rawBody});
  if(proof.providerSignatureVerified!==true||
     proof.sourceRecordAuthenticated!==true||
     proof.formId!==INTAKE_FORM_ID||proof.environment!=='DEV')
   return report('DEV_RECOVERY_SOURCE_NOT_AUTHENTICATED');
  let canonical;
  try{canonical=JSON.stringify(JSON.parse(rawBody.toString('utf8')));}
  catch(_){return report('DEV_RECOVERY_SOURCE_NOT_AUTHENTICATED');}
  const bytes=Buffer.from(canonical,'utf8');
  const ref={
   environment:'DEV',formId:INTAKE_FORM_ID,eventId:proof.eventId,
   submissionId:proof.submissionId,canonicalBytesLength:bytes.length,
   expectedSha256:digest(bytes)
  };
  // Namespaced key recipe is identical to the existing writer.
  const ledgerKeys={
   eventKey:hmac(secret,'event\0'+PROJECT+'\0'+INTAKE_FORM_ID+'\0'+proof.eventId),
   submissionKey:hmac(secret,'submission\0'+PROJECT+'\0'+INTAKE_FORM_ID+'\0'+proof.submissionId),
   payloadKey:hmac(secret,'payload\0'+canonical)
  };
  let receipt;
  try{receipt=await receiptPort.verifyStored(ref);}
  catch(_){receipt=null;}
  const verified=receipt?.status==='VERIFIED'&&receipt.environment==='DEV'&&
   receipt.receiptType===RECEIPT_TYPE&&receipt.immutable===true&&
   receipt.byteLength===bytes.length&&equal(receipt.sha256,ref.expectedSha256);
  const ledger=await checkLedger(ledgerKeys,proof);
  const flags={sourceAuthenticated:true,receiptVerified:verified,
   ledgerPairVerified:ledger==='MATCH'};
  // A consistent pair is still ONLY diagnostic. It must never turn this
  // module into an ACK, contract approval, or replay-write codepath.
  if(ledger==='UNKNOWN')return report('DEV_RECOVERY_LEDGER_READ_UNAVAILABLE',flags);
  if(!verified){
   return report(ledger==='MATCH'?
    'DEV_RECOVERY_LEDGER_WITHOUT_VERIFIED_RECEIPT':
    ledger==='MISSING'?'DEV_RECOVERY_BOTH_NOT_VERIFIED':
    ledger==='PARTIAL'?'DEV_RECOVERY_PARTIAL_LEDGER_AND_RECEIPT_UNVERIFIED':
    'DEV_RECOVERY_LEDGER_CONFLICT_AND_RECEIPT_UNVERIFIED',flags);
  }
  if(ledger==='MISSING')
   return report('DEV_RECOVERY_RECEIPT_ONLY_REDELIVERY_REQUIRED',flags);
  if(ledger==='PARTIAL')
   return report('DEV_RECOVERY_PARTIAL_LEDGER_REQUIRES_REVIEW',flags);
  if(ledger==='CONFLICT')
   return report('DEV_RECOVERY_LEDGER_CONFLICT_REQUIRES_REVIEW',flags);
  return report('DEV_RECOVERY_RECEIPT_AND_LEDGER_CONSISTENT_AUDIT_ONLY',flags);
 }});
}
module.exports={PROJECT,INTAKE_FORM_ID,
 createDevTallyReceiptRecoveryAudit};
