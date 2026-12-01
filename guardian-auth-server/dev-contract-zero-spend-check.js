'use strict';
// One-shot local zero-new-spend contract-version inspection.
// Reads only GitHub-tracked DEV reference note and local code constant.
// No Tally requests, cloud calls, network, file writes, or signer/customer data.
const fs=require('node:fs');
const path=require('node:path');
const {auditDevContractZeroSpendObservation}=
 require('./dev-contract-zero-spend-evidence-audit');
async function main(){
 if(process.argv.length!==2)
  throw Error('DEV_ZERO_SPEND_AUDIT_ARGUMENTS_REJECTED');
 const source=fs.readFileSync(
  path.join(__dirname,'DEV_TALLY_FORM_TERMS_OBSERVED_2026-12-01.md'),'utf8');
 const result=auditDevContractZeroSpendObservation({
  observationMarkdown:source,
  initialNewSpendBudgetKrw:0,
  historicalSubmissionDate:'2026-12-01'
 });
 if(result.initialNewSpendBudgetKrw!==0||
    result.paidCloudEnabled!==false||
    result.deploymentAllowed!==false||
    result.writes!==0||
    result.contractSignedVerified!==false||
    result.paymentEligible!==false||result.passIssuable!==false)
  throw Error('DEV_ZERO_SPEND_AUDIT_UNSAFE_RESULT');
 process.stdout.write(JSON.stringify(result)+'\n');
 process.stdout.write('DEV_ZERO_SPEND_CONTRACT_AUDIT_COMPLETE; no writes; no cloud costs added\n');
 if(result.reason!=='DEV_PUBLIC_OBSERVED_CONTRACT_VERSION_DRIFT')
  process.exitCode=2;
}
if(require.main===module)main().catch(_=>{
 process.stderr.write('DEV_ZERO_SPEND_CONTRACT_AUDIT_FAILED; no writes\n');
 process.exitCode=1;
});
module.exports={main};
