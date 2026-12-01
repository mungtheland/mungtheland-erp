'use strict';
// DEV-ONLY: a signed Tally delivery replay ledger. NOT connected to a server
// route, production Firestore, ERP admission, archive storage or pass issuance.
// Firestore transactions atomically reserve hashed event and submission keys.
// A delivery being accepted is NOT immutable evidence of the displayed terms.
const {createHmac}=require('node:crypto');
const {createDevTallyWebhookVerifier}=require('./dev-tally-webhook-verifier');
const PROJECT='mungtheland-guardian-test';
const INTAKE_FORM_ID='F1Q94W'; // observed as _tallyFormId on DEV tally.so/r/OQGrdk
const EVENTS='dev_tally_webhook_events_v1';
const SUBMISSIONS='dev_tally_webhook_submissions_v1';
const HASH=/^[0-9a-f]{64}$/;
const ret=(reason,fields={})=>Object.freeze({
 status:'NEEDS_REVIEW',reason,environment:'DEV',
 readOnly:fields.writes===0,writes:0,
 replayProtectionSatisfied:false,replayDetected:false,
 sourceRecordImmutable:false,submissionTermsCaptured:false,
 archiveWriteAuthorized:false,contractSignedVerified:false,
 erpApproved:false,paymentEligible:false,passIssuable:false,...fields
});
const hmac=(key,value)=>createHmac('sha256',key).update(value,'utf8').digest('hex');
const match=(a,b)=>typeof a==='string'&&typeof b==='string'&&
 HASH.test(a)&&HASH.test(b)&&a===b;
function createDevTallyReplayLedger({db,signingSecret,ledgerSecret,projectId=PROJECT}={}){
 if(projectId!==PROJECT||db?.projectId!==PROJECT||
   typeof db?.collection!=='function'||typeof db?.runTransaction!=='function'||
   typeof ledgerSecret!=='string'||ledgerSecret.length<32||ledgerSecret.length>512||
   ledgerSecret===signingSecret)
  throw Error('DEV_TALLY_REPLAY_LEDGER_NOT_CONFIGURED');
 // A verifier is created privately with the fixed DEV *internal* form ID.
 // No caller-supplied boolean or URL slug can bypass its HMAC check.
 const verifier=createDevTallyWebhookVerifier({
  signingSecret,expectedFormId:INTAKE_FORM_ID,projectId:PROJECT
 });
 const key=Buffer.from(ledgerSecret,'utf8');
 const eventCol=db.collection(EVENTS),submissionCol=db.collection(SUBMISSIONS);
 if(typeof eventCol?.doc!=='function'||typeof submissionCol?.doc!=='function')
  throw Error('DEV_TALLY_REPLAY_LEDGER_NOT_CONFIGURED');
 return Object.freeze({async inspectAndRecord({headers,rawBody}={}){
  const proof=verifier.verify({headers,rawBody});
  if(proof.providerSignatureVerified!==true||
    proof.sourceRecordAuthenticated!==true||proof.formId!==INTAKE_FORM_ID||
    proof.environment!=='DEV'||proof.writes!==0||
    proof.contractSignedVerified!==false||proof.paymentEligible!==false)
   return ret('DEV_REPLAY_SIGNED_SOURCE_UNVERIFIED',{writes:0,readOnly:true});
  // These are only key fingerprints. Do not store raw signed payload, URLs,
  // respondent identity, user answers, or signing secrets in Firestore.
  const eventKey=hmac(key,'event\0'+PROJECT+'\0'+proof.formId+'\0'+proof.eventId);
  const submissionKey=hmac(key,'submission\0'+PROJECT+'\0'+proof.formId+'\0'+proof.submissionId);
  let canonical;
  try{canonical=JSON.stringify(JSON.parse(rawBody.toString('utf8')));}
  catch(_){return ret('DEV_REPLAY_PAYLOAD_INVALID',{writes:0,readOnly:true});}
  const payloadKey=hmac(key,'payload\0'+canonical);
  const eventRef=eventCol.doc(eventKey);
  const submissionRef=submissionCol.doc(submissionKey);
  try{
   const outcome=await db.runTransaction(async tx=>{
    if(typeof tx?.get!=='function'||typeof tx?.create!=='function')
     throw Error('UNTRUSTED_TRANSACTION');
    // Firestore transactions require all reads before any writes.
    const eventSnap=await tx.get(eventRef);
    const submissionSnap=await tx.get(submissionRef);
    if(!eventSnap||!submissionSnap||
       typeof eventSnap.exists!=='boolean'||
       typeof submissionSnap.exists!=='boolean')
     throw Error('UNTRUSTED_SNAPSHOT');
    if(eventSnap.exists!==submissionSnap.exists)
     return 'PARTIAL_HISTORY';
    if(eventSnap.exists){
     const priorEvent=eventSnap.data(),priorSubmission=submissionSnap.data();
     const same=priorEvent?.eventKey===eventKey&&
       priorEvent?.submissionKey===submissionKey&&
       priorEvent?.payloadKey===payloadKey&&
       priorSubmission?.eventKey===eventKey&&
       priorSubmission?.submissionKey===submissionKey&&
       priorSubmission?.payloadKey===payloadKey&&
       priorEvent?.recordVersion===1&&priorSubmission?.recordVersion===1;
     return same?'DUPLICATE':'CONFLICT';
    }
    // Both creates MUST be in the same transaction. Never upsert or delete.
    const data={recordVersion:1,environment:'DEV',sourceFormId:INTAKE_FORM_ID,
      eventKey,submissionKey,payloadKey,sourceCreatedAt:proof.sourceCreatedAt};
    tx.create(eventRef,{...data,recordType:'EVENT'});
    tx.create(submissionRef,{...data,recordType:'SUBMISSION'});
    return 'RECORDED';
   });
   if(outcome==='RECORDED')
    return ret('DEV_REPLAY_EVENT_RECORDED_ONLY',{
     status:'NEEDS_REVIEW',readOnly:false,writes:2,
     replayProtectionSatisfied:true
    });
   if(outcome==='DUPLICATE')
    return ret('DEV_REPLAY_DUPLICATE_IGNORED',{
     readOnly:true,writes:0,replayProtectionSatisfied:true,replayDetected:true
    });
   if(outcome==='PARTIAL_HISTORY')
    return ret('DEV_REPLAY_LEDGER_INCONSISTENT',{readOnly:true,writes:0});
   return ret('DEV_REPLAY_EVENT_CONFLICT',{readOnly:true,writes:0});
  }catch(_){
   // A transaction error may happen after commit; outcome is *unknown*.
   // Do not retry blindly or report writes:0; reconcile on the next read.
   return ret('DEV_REPLAY_COMMIT_OUTCOME_UNKNOWN',{writes:null,readOnly:false});
  }
 }});
}
module.exports={PROJECT,INTAKE_FORM_ID,EVENTS,SUBMISSIONS,createDevTallyReplayLedger};
