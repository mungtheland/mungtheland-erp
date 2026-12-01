'use strict';
// One-shot read-only timing-only check against the pre-existing fixed DEV
// GET /forms/OQGrdk/submissions. Outputs only three count buckets and
// warnings; no raw submission timestamps, IDs, answers or signer data.
const {fixedGet}=require('./dev-tally-rest-submission-ids-readonly-check');
const {FORM_ID,inspectDevTimesWithGet}=
 require('./dev-tally-version-submission-time-readonly');
async function main(){
 if(process.argv.length!==2)throw Error('DEV_VERSION_TIME_ARGS_NOT_ALLOWED');
 const result=await inspectDevTimesWithGet({
  get:fixedGet,apiKey:process.env.MD_DEV_TALLY_API_KEY
 });
 if(result.sourceFormId!==FORM_ID||FORM_ID!=='OQGrdk'||
  result.readOnly!==true||result.writes!==0||
  result.versionHistoryPublishedStateVerified!==false||
  result.displayedTermsAtSubmissionVerified!==false||
  result.contractSignedVerified!==false||
  result.paymentEligible!==false||result.passIssuable!==false||
  result.deploymentAllowed!==false)
  throw Error('DEV_VERSION_TIME_UNSAFE_RESULT');
 process.stdout.write(JSON.stringify(result)+'\n');
 process.stdout.write('DEV_VERSION_TIME_COMPARISON_READONLY; no IDs, no writes\n');
 if(result.restSubmissionTimesChecked!==true)process.exitCode=2;
}
if(require.main===module)main().catch(_=>{
 process.stderr.write('DEV_VERSION_TIME_GET_UNAVAILABLE; no IDs, no writes\n');
 process.exitCode=1;
});
module.exports={main};
