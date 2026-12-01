'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {RULES,evaluateDevTallyRecoveryDisposition:evaluate}=
 require('./dev-tally-recovery-operator-policy');
const defaultAudit=()=>({
 status:'NEEDS_REVIEW',environment:'DEV',readOnly:true,writes:0,
 ackAllowed:false,automaticReplayAllowed:false,
 sourceAuthenticated:true,receiptVerified:true,ledgerPairVerified:true,
 originalSignedContractArchived:false,submissionTermsCaptured:false,
 contractSignedVerified:false,erpApproved:false,paymentEligible:false,
 passIssuable:false,reason:'DEV_RECOVERY_RECEIPT_AND_LEDGER_CONSISTENT_AUDIT_ONLY',
 eventId:'SYNTHETIC_EVENT_SECRET',submittedName:'SYNTHETIC_PRIVATE_PERSON'
});
function auditFor(reason){
 const p=RULES[reason];
 return {...defaultAudit(),reason,sourceAuthenticated:p.source,
  receiptVerified:p.receipt===null?false:p.receipt,
  ledgerPairVerified:p.ledger};
}
function safelyBlocked(a){
 assert.equal(a.environment,'DEV');assert.equal(a.status,'NEEDS_REVIEW');
 assert.equal(a.readOnly,true);assert.equal(a.writes,0);
 assert.equal(a.ackAllowed,false);assert.equal(a.autoRepairAllowed,false);
 assert.equal(a.automaticRedeliveryAllowed,false);
 assert.equal(a.manualApprovalRequired,true);
 for(const key of ['contractSignedVerified','erpApproved','paymentEligible','passIssuable'])
  assert.equal(a[key],false);
 const txt=JSON.stringify(a);
 assert.equal(txt.includes('SYNTHETIC_PRIVATE_PERSON'),false);
 assert.equal(txt.includes('SYNTHETIC_EVENT_SECRET'),false);
 assert.equal('rawBody'in a,false);assert.equal('receiptBytes'in a,false);
}
test('all ten recovery codes have explicit immutable operator rules',()=>{
 assert.equal(Object.keys(RULES).length,10);
 assert.ok(Object.isFrozen(RULES));
 for(const rule of Object.values(RULES))assert.ok(Object.isFrozen(rule));
});
test('fully consistent diagnostic is only audit-consistent, not acknowledgment',()=>{
 const a=evaluate(defaultAudit());safelyBlocked(a);
 assert.equal(a.diagnosticRecognized,true);
 assert.equal(a.disposition,'AUDIT_CONSISTENT_ONLY');
 assert.equal(a.severity,'INFO');
 assert.equal(a.operatorAction,'RETAIN_READ_ONLY_AUDIT_RESULT');
 assert.equal(a.mayPerformReadOnlyRecheck,false);
});
test('verified receipt without ledger must go to manual provider history review',()=>{
 const a=evaluate(auditFor('DEV_RECOVERY_RECEIPT_ONLY_REDELIVERY_REQUIRED'));
 safelyBlocked(a);
 assert.equal(a.disposition,'MANUAL_RECOVERY_REVIEW');
 assert.equal(a.operatorAction,'VERIFY_PROVIDER_REDELIVERY_AND_LEDGER_HISTORY');
});
test('complete ledger without verified receipt is critical integrity incident',()=>{
 const a=evaluate(auditFor('DEV_RECOVERY_LEDGER_WITHOUT_VERIFIED_RECEIPT'));
 safelyBlocked(a);
 assert.equal(a.severity,'CRITICAL');
 assert.equal(a.operatorAction,'INVESTIGATE_MISSING_OR_CORRUPT_RECEIPT');
});
test('neither storage record verified requires independently sourced Tally data',()=>{
 const a=evaluate(auditFor('DEV_RECOVERY_BOTH_NOT_VERIFIED'));
 safelyBlocked(a);assert.equal(a.disposition,'MANUAL_SOURCE_REVIEW');
});
test('partial Firestore pair with GCS receipt cannot trigger automatic repair',()=>{
 const a=evaluate(auditFor('DEV_RECOVERY_PARTIAL_LEDGER_REQUIRES_REVIEW'));
 safelyBlocked(a);
 assert.equal(a.operatorAction,'INVESTIGATE_ATOMIC_LEDGER_INCONSISTENCY');
});
test('partial ledger and missing GCS is critical and fail closed',()=>{
 const a=evaluate(auditFor('DEV_RECOVERY_PARTIAL_LEDGER_AND_RECEIPT_UNVERIFIED'));
 safelyBlocked(a);assert.equal(a.disposition,'MANUAL_INTEGRITY_REVIEW');
});
test('ledger conflicts require security investigation, not an overwrite',()=>{
 for(const reason of ['DEV_RECOVERY_LEDGER_CONFLICT_REQUIRES_REVIEW',
   'DEV_RECOVERY_LEDGER_CONFLICT_AND_RECEIPT_UNVERIFIED']){
  const a=evaluate(auditFor(reason));safelyBlocked(a);
  assert.equal(a.disposition,'SECURITY_INVESTIGATION');
  assert.equal(a.severity,'CRITICAL');
 }
});
test('transient Firestore read unavailability allows only a manual read-only recheck',()=>{
 for(const receiptVerified of [true,false]){
  const a=evaluate({...auditFor('DEV_RECOVERY_LEDGER_READ_UNAVAILABLE'),
   receiptVerified});
  safelyBlocked(a);assert.equal(a.disposition,'READ_ONLY_RECHECK_REQUIRED');
  assert.equal(a.mayPerformReadOnlyRecheck,true);
  assert.equal(a.automaticRedeliveryAllowed,false);
 }
});
test('unsigned source is rejected without any further processing',()=>{
 const a=evaluate(auditFor('DEV_RECOVERY_SOURCE_NOT_AUTHENTICATED'));
 safelyBlocked(a);assert.equal(a.disposition,'REJECT_UNAUTHENTICATED_DELIVERY');
});
test('unexpected or untrusted reason never inherits a privileged operator decision',()=>{
 for(const reason of [undefined,'','SUCCESS','DEV_APPROVED','__proto__']){
  const a=evaluate({...defaultAudit(),reason});
  safelyBlocked(a);assert.equal(a.diagnosticRecognized,false);
  assert.equal(a.disposition,'UNVERIFIED_DIAGNOSTIC');
 }
});
test('contradictory proof flags are never accepted as consistent',()=>{
 for(const patch of [
  {sourceAuthenticated:false},{receiptVerified:false},
  {ledgerPairVerified:false},{status:'APPROVED'},
  {environment:'PROD'},{readOnly:false},{writes:2},
  {ackAllowed:true},{automaticReplayAllowed:true},
  {originalSignedContractArchived:true},{submissionTermsCaptured:true},
  {contractSignedVerified:true},{erpApproved:true},
  {paymentEligible:true},{passIssuable:true}
 ]){
  const a=evaluate({...defaultAudit(),...patch});safelyBlocked(a);
  assert.equal(a.diagnosticRecognized,false);
 }
});
test('foreign and malformed inputs are never trusted',()=>{
 for(const bad of [undefined,null,'ok',[],123,{},new Date()]){
  const a=evaluate(bad);safelyBlocked(a);
  assert.equal(a.disposition,'UNVERIFIED_DIAGNOSTIC');
 }
});
test('every known disposition always denies acknowledgment, replay and pass issuance',()=>{
 for(const reason of Object.keys(RULES)){
  const a=evaluate(auditFor(reason));safelyBlocked(a);
  assert.equal(a.diagnosticRecognized,true);
 }
});
test('output never leaks audit identifiers, private data, HMAC keys or URLs',()=>{
 const source={...defaultAudit(),sourceUrl:'https://private.example/path',
  signature:'SECRET_HMAC_ABC',rawBody:'SENSITIVE_BYTES'};
 const a=evaluate(source);
 safelyBlocked(a);
 const txt=JSON.stringify(a);
 assert.equal(txt.includes('https://'),false);
 assert.equal(txt.includes('SECRET_HMAC'),false);
 assert.equal(txt.includes('SENSITIVE_BYTES'),false);
});
