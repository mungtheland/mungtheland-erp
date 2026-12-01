'use strict';
// Read-only source posture check for the isolated DEV Tally webhook branch.
// This is NOT a deployment authorizer; source checks do not prove cloud IAM,
// secrets, retention, actual webhook delivery, signer identity or legal consent.
const PROJECT='mungtheland-guardian-test';
const FILES=Object.freeze([
 'local-server.js',
 'mungtheland-start-laptop-dev.js',
 'package.json',
 'dev-tally-ingress-dry-run.js',
 'dev-tally-gcs-receipt-store.js',
 'dev-tally-webhook-replay-ledger.js',
 'dev-tally-receipt-recovery-audit.js'
]);
const REMAINING=Object.freeze([
 'SEPARATE_HTTPS_RECEIVER_NOT_DEPLOYED',
 'TALLY_SIGNING_SECRET_NOT_LIVE_VERIFIED',
 'DEV_SECRET_MANAGER_IAM_NOT_REVIEWED',
 'DEV_GCS_RECEIPT_BUCKET_NOT_PROVISIONED',
 'GCS_IMMUTABILITY_AND_RETENTION_NOT_LIVE_VERIFIED',
 'FIRESTORE_TRANSACTION_WRITES_NOT_LIVE_TESTED',
 'LIVE_TALLY_WEBHOOK_DELIVERY_NOT_TESTED',
 'INDEPENDENT_CONTRACT_TERMS_AND_SIGNER_EVIDENCE_MISSING',
 'PRIVACY_RETENTION_AND_DELETION_POLICY_NOT_APPROVED',
 'RETRY_RECONCILIATION_AND_ALERTING_NOT_LIVE_VERIFIED',
 'SERVICE_IDENTITY_AND_PUBLIC_INGRESS_NOT_REVIEWED'
]);
const output=(reason,detail={})=>Object.freeze({
 status:'DEPLOYMENT_BLOCKED',reason,environment:'DEV',
 projectId:PROJECT,readOnly:true,writes:0,
 localhostIsolationObserved:false,syntheticModulesUnwired:false,
 codeSafetyMarkersObserved:false,sourceAuditComplete:false,
 deploymentAllowed:false,productionFormEditable:false,
 contractSignedVerified:false,erpApproved:false,paymentEligible:false,
 passIssuable:false,remainingRequirements:REMAINING,...detail
});
function createDevTallyPredeployRepoAudit({readSource,projectId=PROJECT}={}){
 if(projectId!==PROJECT||typeof readSource!=='function')
  throw Error('DEV_TALLY_PREDEPLOY_AUDIT_NOT_CONFIGURED');
 return Object.freeze({async inspect(){
  const data={};
  try{
   for(const file of FILES){
    const body=await readSource(file);
    if(typeof body!=='string'||!body.length||
       Buffer.byteLength(body,'utf8')>256*1024)
     return output('DEV_PREDEPLOY_SOURCE_UNAVAILABLE');
    data[file]=body;
   }
  }catch(_){return output('DEV_PREDEPLOY_SOURCE_UNAVAILABLE');}
  const server=data['local-server.js'];
  const launcher=data['mungtheland-start-laptop-dev.js'];
  const ingress=data['dev-tally-ingress-dry-run.js'];
  const storage=data['dev-tally-gcs-receipt-store.js'];
  const ledger=data['dev-tally-webhook-replay-ledger.js'];
  const recovery=data['dev-tally-receipt-recovery-audit.js'];
  let pkg;
  try{pkg=JSON.parse(data['package.json']);}
  catch(_){return output('DEV_PREDEPLOY_SOURCE_INVALID');}
  const hostSafe=server.includes(".listen(port,'127.0.0.1'")&&
   !server.includes(".listen(port,'0.0.0.0'")&&
   !server.includes(".listen(port,'::'");
  const unwired=!server.includes('dev-tally-ingress-dry-run')&&
   !server.includes('dev-tally-gcs-receipt-store')&&
   !server.includes('dev-tally-durable-receipt-plan')&&
   !server.includes('dev-tally-webhook-replay-ledger')&&
   !server.includes('dev-tally-receipt-recovery-audit');
  const markerSafe=pkg?.private===true&&
   typeof pkg?.scripts?.test==='string'&&
   pkg.scripts.test.includes('node --test')&&
   launcher.includes("MD_TEST_ARRIVAL_WRITE: 'disabled'")&&
   launcher.includes("MD_TEST_ATTENDANCE_PERSIST: 'disabled'")&&
   launcher.includes("MD_TEST_ATTENDANCE_FIRESTORE: 'disabled'")&&
   ingress.includes('DEV_WEBHOOK_DURABLE_RECEIPT_NOT_CONNECTED')&&
   ingress.includes("response(503,")&&
   !ingress.includes("require('node:http')")&&
   storage.includes('ifGenerationMatch:0')&&
   storage.includes('DEV_CANONICAL_TALLY_DELIVERY_CREATE_ONCE')&&
   ledger.includes('runTransaction')&&ledger.includes('tx.create(')&&
   recovery.includes('{readOnly:true}')&&
   recovery.includes('ackAllowed:false');
  const flags={
   localhostIsolationObserved:hostSafe,
   syntheticModulesUnwired:unwired,
   codeSafetyMarkersObserved:markerSafe,
   sourceAuditComplete:true
  };
  if(!hostSafe||!unwired||!markerSafe)
   return output('DEV_PREDEPLOY_SOURCE_BOUNDARY_REQUIRES_REVIEW',flags);
  // Success means only that selected local source invariants were seen.
  // There is NO branch that returns DEPLOYMENT_ALLOWED.
  return output('DEV_PREDEPLOY_SOURCE_CHECKS_ONLY',flags);
 }});
}
module.exports={PROJECT,FILES,REMAINING,createDevTallyPredeployRepoAudit};
