'use strict';
// Synthetic-only DEV orchestration design; NOT an HTTP handler, NOT wired to GCS,
// Firestore, local-server.js, Tally, or any deployed resource.
// Durable canonical Tally DELIVERY is not the signed contract package.
// HMAC signs JSON.stringify(parsedBody) per Tally, so preserve exactly those
// canonical signed bytes; raw HTTP formatting need not be stable on retries.
const {createHash,timingSafeEqual}=require('node:crypto');
const {createDevTallyWebhookVerifier}=require('./dev-tally-webhook-verifier');
const {INTAKE_FORM_ID,PROJECT}=require('./dev-tally-webhook-replay-ledger');
const ID=/^[A-Za-z0-9._:-]{1,160}$/;
const SHA=/^[a-f0-9]{64}$/;
const makeDigest=bytes=>createHash('sha256').update(bytes).digest('hex');
function equalsHash(expected,actual){
 return typeof expected==='string'&&typeof actual==='string'&&
  SHA.test(expected)&&SHA.test(actual)&&
  timingSafeEqual(Buffer.from(expected,'hex'),Buffer.from(actual,'hex'));
}
function outcome(reason,details={}){
 return Object.freeze({
  status:'NEEDS_REVIEW',reason,environment:'DEV',
  syntheticOnly:true,deliveryAcknowledged:false,
  wouldAcknowledge:false,simulatedHttpStatus:503,
  receiptVerified:false,replayLedgerVerified:false,
  originalSignedContractArchived:false,submissionTermsCaptured:false,
  signerIdentityVerified:false,contractSignedVerified:false,
  archiveWriteAuthorized:false,erpApproved:false,paymentEligible:false,
  passIssuable:false,
  writes:0,readOnly:true,...details
 });
}
function createDevTallyDurableReceiptPlan({
 signingSecret,receiptPort,replayPort,projectId=PROJECT,mode
}={}){
 if(mode!=='SYNTHETIC_ONLY'||projectId!==PROJECT||
    receiptPort?.kind!=='DEV_CANONICAL_TALLY_DELIVERY_CREATE_ONCE'||
    typeof receiptPort.createOnce!=='function'||
    typeof receiptPort.verifyStored!=='function'||
    replayPort?.kind!=='DEV_SIGNED_TALLY_REPLAY_LEDGER'||
    typeof replayPort.inspectAndRecord!=='function')
  throw Error('DEV_TALLY_DURABLE_PLAN_TRUSTED_PORTS_REQUIRED');
 const verifier=createDevTallyWebhookVerifier({
  signingSecret,expectedFormId:INTAKE_FORM_ID,projectId:PROJECT
 });
 async function verifiedReceipt(ref){
  let r;
  try{r=await receiptPort.verifyStored(ref);}
  catch(_){return false;}
  return r?.status==='VERIFIED'&&r.environment==='DEV'&&
   r.receiptType==='SIGNED_TALLY_CANONICAL_EVENT'&&
   r.immutable===true&&r.byteLength===ref.canonicalBytesLength&&
   equalsHash(r.sha256,ref.expectedSha256);
 }
 return Object.freeze({async inspect({headers,rawBody}={}){
  const proof=verifier.verify({headers,rawBody});
  if(proof.providerSignatureVerified!==true||
     proof.sourceRecordAuthenticated!==true||proof.formId!==INTAKE_FORM_ID||
     proof.environment!=='DEV'||!ID.test(proof.eventId||'')||
     !ID.test(proof.submissionId||''))
   return outcome('DEV_DURABLE_TALLY_SIGNATURE_UNVERIFIED');
  let bytes;
  try{bytes=Buffer.from(JSON.stringify(JSON.parse(rawBody.toString('utf8'))),'utf8');}
  catch(_){return outcome('DEV_DURABLE_CANONICAL_PAYLOAD_INVALID');}
  const ref=Object.freeze({
   environment:'DEV',formId:INTAKE_FORM_ID,
   eventId:proof.eventId,submissionId:proof.submissionId,
   expectedSha256:makeDigest(bytes),canonicalBytesLength:bytes.length
  });
  // This receipt must be a separate append-only store with a verified
  // generation and create-if-absent semantics; the existing contract archive
  // GCS path is intentionally NOT reused for webhook delivery receipts.
  let write;
  try{write=await receiptPort.createOnce({...ref,canonicalBytes:bytes});}
  catch(_){return outcome('DEV_DURABLE_RECEIPT_WRITE_OUTCOME_UNKNOWN',{
   writes:null,readOnly:false});}
  const created=write?.status==='CREATED'&&write.writes===1;
  const exists=write?.status==='ALREADY_EXISTS'&&write.writes===0;
  const unknown=write?.status==='UNKNOWN'&&write.writes===null;
  if(!created&&!exists&&!unknown)
   return outcome('DEV_DURABLE_RECEIPT_NOT_RECORDED',{
    writes:write?.writes===0?0:null,readOnly:false});
  const writes=created?1:exists?0:null;
  const firstVerified=await verifiedReceipt(ref);
  if(!firstVerified)
   return outcome('DEV_DURABLE_RECEIPT_NOT_VERIFIED',{
    writes,readOnly:false});
  let ledger;
  try{ledger=await replayPort.inspectAndRecord({headers,rawBody});}
  catch(_){return outcome('DEV_DURABLE_REPLAY_OUTCOME_UNKNOWN',{
   writes:null,readOnly:false,receiptVerified:true});}
  const validFirst=ledger?.reason==='DEV_REPLAY_EVENT_RECORDED_ONLY'&&
    ledger.writes===2&&ledger.replayProtectionSatisfied===true&&
    ledger.replayDetected===false;
  const validDuplicate=ledger?.reason==='DEV_REPLAY_DUPLICATE_IGNORED'&&
    ledger.writes===0&&ledger.replayProtectionSatisfied===true&&
    ledger.replayDetected===true;
  if(ledger?.environment!=='DEV'||ledger.status!=='NEEDS_REVIEW'||
     ledger.contractSignedVerified!==false||
     ledger.paymentEligible!==false||
     (!validFirst&&!validDuplicate))
   return outcome('DEV_DURABLE_REPLAY_NOT_CONFIRMED',{
    writes:null,readOnly:false,receiptVerified:true});
  const postVerified=await verifiedReceipt(ref);
  if(!postVerified)
   return outcome('DEV_DURABLE_RECEIPT_POSTCHECK_UNAVAILABLE',{
    writes:null,readOnly:false,replayLedgerVerified:true});
  // Hypothetical 204 response only for synthetic tests. Do not convert
  // this to an actual Tally 2xx until full ingester, privacy, Cloud Run,
  // independent immutable storage and operational gates are implemented.
  return outcome('DEV_DURABLE_CANONICAL_DELIVERY_PLAN_READY',{
   status:'PLAN_ONLY',wouldAcknowledge:true,simulatedHttpStatus:204,
   receiptVerified:true,replayLedgerVerified:true,
   replayDetected:validDuplicate,
   writes:writes===null?null:writes+ledger.writes,
   readOnly:false
  });
 }});
}
module.exports={PROJECT,INTAKE_FORM_ID,createDevTallyDurableReceiptPlan};
