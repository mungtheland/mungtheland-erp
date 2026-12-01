'use strict';
// One-shot DEV-only static source audit. No network or cloud access, no writes,
// no HTTP listener and no deployment. Does NOT authorize Cloud Run or Tally.
const path=require('node:path');
const fs=require('node:fs/promises');
const {createDevTallyPredeployRepoAudit}=require('./dev-tally-predeploy-repo-audit');
async function main(){
 if(process.argv.length!==2)
  throw Error('DEV_PREDEPLOY_SOURCE_AUDIT_ARGUMENTS_REJECTED');
 const audit=createDevTallyPredeployRepoAudit({
  readSource:filename=>fs.readFile(path.join(__dirname,filename),'utf8')
 });
 const result=await audit.inspect();
 if(result.deploymentAllowed!==false||result.readOnly!==true||
    result.writes!==0||result.status!=='DEPLOYMENT_BLOCKED')
  throw Error('DEV_PREDEPLOY_UNSAFE_RESULT');
 process.stdout.write(JSON.stringify(result)+'\n');
 process.stdout.write('DEV_PREDEPLOY_SOURCE_AUDIT_COMPLETE; no writes; deployment blocked\n');
 if(result.reason!=='DEV_PREDEPLOY_SOURCE_CHECKS_ONLY')process.exitCode=2;
}
if(require.main===module)
 main().catch(()=>{
  process.stderr.write('DEV_PREDEPLOY_SOURCE_AUDIT_FAILED; no writes\n');
  process.exitCode=1;
 });
module.exports={main};
