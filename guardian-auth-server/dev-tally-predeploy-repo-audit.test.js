'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {PROJECT,FILES,REMAINING,createDevTallyPredeployRepoAudit:make}=
 require('./dev-tally-predeploy-repo-audit');
function samples(){
 return {
  'local-server.js':"http.createServer(()=>{}).listen(port,'127.0.0.1',()=>{});",
  'mungtheland-start-laptop-dev.js':[
   "MD_TEST_ARRIVAL_WRITE: 'disabled'",
   "MD_TEST_ATTENDANCE_PERSIST: 'disabled'",
   "MD_TEST_ATTENDANCE_FIRESTORE: 'disabled'"
  ].join('\n'),
  'package.json':JSON.stringify({private:true,scripts:{test:'node --test *.test.js'}}),
  'dev-tally-ingress-dry-run.js':
   "return response(503,'DEV_WEBHOOK_DURABLE_RECEIPT_NOT_CONNECTED')",
  'dev-tally-gcs-receipt-store.js':
   "const kind='DEV_CANONICAL_TALLY_DELIVERY_CREATE_ONCE'; ifGenerationMatch:0",
  'dev-tally-webhook-replay-ledger.js':
   "db.runTransaction(async tx=>{tx.create(ref,{})})",
  'dev-tally-receipt-recovery-audit.js':
   "return {ackAllowed:false}; db.runTransaction(fn,{readOnly:true})"
 };
}
async function inspect(source=samples()){
 const seen=[];
 const result=await make({readSource:async file=>{
  seen.push(file);return source[file];
 }}).inspect();
 return {result,seen};
}
function blocked(r){
 assert.equal(r.status,'DEPLOYMENT_BLOCKED');
 assert.equal(r.environment,'DEV');assert.equal(r.projectId,PROJECT);
 assert.equal(r.readOnly,true);assert.equal(r.writes,0);
 assert.equal(r.deploymentAllowed,false);
 assert.equal(r.productionFormEditable,false);
 for(const field of ['contractSignedVerified','erpApproved',
  'paymentEligible','passIssuable'])assert.equal(r[field],false);
 assert.deepEqual(r.remainingRequirements,REMAINING);
 assert.equal(JSON.stringify(r).includes('PRIVATE_CUSTOMER'),false);
 assert.equal(JSON.stringify(r).includes('SECRET_SIGNING_KEY'),false);
}
test('exact seven source files are allowlisted, not dynamic input paths',()=>{
 assert.deepEqual(FILES,[
  'local-server.js','mungtheland-start-laptop-dev.js','package.json',
  'dev-tally-ingress-dry-run.js','dev-tally-gcs-receipt-store.js',
  'dev-tally-webhook-replay-ledger.js',
  'dev-tally-receipt-recovery-audit.js'
 ]);
 assert.ok(Object.isFrozen(FILES));
 assert.ok(Object.isFrozen(REMAINING));
});
test('safe source markers still remain DEPLOYMENT_BLOCKED',async()=>{
 const {result,seen}=await inspect();blocked(result);
 assert.deepEqual(seen,FILES);
 assert.equal(result.reason,'DEV_PREDEPLOY_SOURCE_CHECKS_ONLY');
 assert.equal(result.localhostIsolationObserved,true);
 assert.equal(result.syntheticModulesUnwired,true);
 assert.equal(result.codeSafetyMarkersObserved,true);
 assert.equal(result.sourceAuditComplete,true);
 assert.equal(result.deploymentAllowed,false);
});
test('current real repository source markers pass structural audit, not deploy gate',async()=>{
 const audit=make({readSource:file=>
  fs.readFile(path.join(__dirname,file),'utf8')});
 const r=await audit.inspect();blocked(r);
 assert.equal(r.reason,'DEV_PREDEPLOY_SOURCE_CHECKS_ONLY');
 assert.equal(r.deploymentAllowed,false);
});
test('localhost server bind changed to public interface is blocked',async()=>{
 const data=samples();
 data['local-server.js']=data['local-server.js'].replace(
  "'127.0.0.1'","'0.0.0.0'");
 const {result}=await inspect(data);blocked(result);
 assert.equal(result.reason,'DEV_PREDEPLOY_SOURCE_BOUNDARY_REQUIRES_REVIEW');
 assert.equal(result.localhostIsolationObserved,false);
});
test('an accidental live ingress import into localhost is detected',async()=>{
 for(const name of [
  'dev-tally-ingress-dry-run','dev-tally-gcs-receipt-store',
  'dev-tally-durable-receipt-plan','dev-tally-webhook-replay-ledger',
  'dev-tally-receipt-recovery-audit'
 ]){
  const data=samples();
  data['local-server.js']+="require('./"+name+"');";
  const {result}=await inspect(data);blocked(result);
  assert.equal(result.syntheticModulesUnwired,false);
 }
});
test('launcher toggles any of three optional writes on cause BLOCKED',async()=>{
 for(const marker of [
  'MD_TEST_ARRIVAL_WRITE','MD_TEST_ATTENDANCE_PERSIST',
  'MD_TEST_ATTENDANCE_FIRESTORE']){
  const data=samples();
  data['mungtheland-start-laptop-dev.js']=
   data['mungtheland-start-laptop-dev.js'].replace(
    marker+": 'disabled'",marker+": 'enabled'");
  const {result}=await inspect(data);blocked(result);
  assert.equal(result.codeSafetyMarkersObserved,false);
 }
});
test('public package.json or removed Node.js tests cause boundary failure',async()=>{
 for(const pkg of [
  {private:false,scripts:{test:'node --test *.test.js'}},
  {private:true,scripts:{test:'echo skipped'}},
  {private:true,scripts:{}}
 ]){
  const data=samples();data['package.json']=JSON.stringify(pkg);
  const {result}=await inspect(data);blocked(result);
  assert.equal(result.codeSafetyMarkersObserved,false);
 }
});
test('ingress changing from fail-closed to success cannot pass audit',async()=>{
 const data=samples();
 data['dev-tally-ingress-dry-run.js']="return response(204,'ACK');";
 const {result}=await inspect(data);blocked(result);
 assert.equal(result.codeSafetyMarkersObserved,false);
});
test('missing GCS create-only precondition never counts as verified',async()=>{
 const data=samples();
 data['dev-tally-gcs-receipt-store.js']=
  "const kind='DEV_CANONICAL_TALLY_DELIVERY_CREATE_ONCE';";
 const {result}=await inspect(data);blocked(result);
 assert.equal(result.codeSafetyMarkersObserved,false);
});
test('missing Firestore transaction or read-only recovery marker gets blocked',async()=>{
 for(const file of [
  'dev-tally-webhook-replay-ledger.js',
  'dev-tally-receipt-recovery-audit.js'
 ]){
  const data=samples();data[file]='empty file with no safety protections';
  const {result}=await inspect(data);blocked(result);
  assert.equal(result.codeSafetyMarkersObserved,false);
 }
});
test('missing or unreadable source returns safe failure without throwing',async()=>{
 for(const file of FILES){
  const data=samples();delete data[file];
  const {result}=await inspect(data);blocked(result);
  assert.equal(result.reason,'DEV_PREDEPLOY_SOURCE_UNAVAILABLE');
 }
 const r=await make({readSource:async()=>{throw Error('SECRET_SIGNING_KEY');}})
  .inspect();
 blocked(r);assert.equal(r.reason,'DEV_PREDEPLOY_SOURCE_UNAVAILABLE');
});
test('malformed package JSON and excessive source size fail closed',async()=>{
 const broken=samples();broken['package.json']='{broken';
 const a=(await inspect(broken)).result;blocked(a);
 assert.equal(a.reason,'DEV_PREDEPLOY_SOURCE_INVALID');
 const massive=samples();massive['local-server.js']='X'.repeat(300000);
 const b=(await inspect(massive)).result;blocked(b);
 assert.equal(b.reason,'DEV_PREDEPLOY_SOURCE_UNAVAILABLE');
});
test('wrong project and missing reader fail at construction',()=>{
 assert.throws(()=>make({}),/DEV_TALLY_PREDEPLOY_AUDIT_NOT_CONFIGURED/);
 assert.throws(()=>make({readSource:async()=>'',projectId:'production'}),
  /DEV_TALLY_PREDEPLOY_AUDIT_NOT_CONFIGURED/);
});
test('all reported missing controls are explicit and cannot be removed by client input',async()=>{
 const {result}=await inspect();blocked(result);
 assert.ok(result.remainingRequirements.length>=10);
 assert.ok(result.remainingRequirements.includes(
  'INDEPENDENT_CONTRACT_TERMS_AND_SIGNER_EVIDENCE_MISSING'));
 assert.ok(result.remainingRequirements.includes(
  'FIRESTORE_TRANSACTION_WRITES_NOT_LIVE_TESTED'));
 assert.ok(result.remainingRequirements.includes(
  'LIVE_TALLY_WEBHOOK_DELIVERY_NOT_TESTED'));
 assert.equal(Object.isFrozen(result),true);
});
