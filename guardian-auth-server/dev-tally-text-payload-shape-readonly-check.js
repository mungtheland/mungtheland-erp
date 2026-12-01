'use strict';
// Local one-shot schema-only probe, exact authenticated GET /forms/OQGrdk.
// No responses, file writes, HTML, contract text, arbitrary field names,
// secret keys or signed URLs are sent to stdout or persisted.
const {fixedGet}=require('./dev-tally-current-terms-block-digest-check');
const {inspectWithGet,FORM_ID}=
 require('./dev-tally-text-payload-shape-readonly');
async function main(){
 if(process.argv.length!==2)throw Error('DEV_TEXT_SHAPE_ARGS_NOT_ALLOWED');
 const result=await inspectWithGet({
  get:fixedGet,apiKey:process.env.MD_DEV_TALLY_API_KEY
 });
 if(result.sourceFormId!==FORM_ID||FORM_ID!=='OQGrdk'||
   result.readOnly!==true||result.writes!==0||
   result.currentFormContentVerified!==false||
   result.publishedRevisionVerified!==false||
   result.contractSignedVerified!==false||
   result.paymentEligible!==false||result.passIssuable!==false||
   result.deploymentAllowed!==false)
  throw Error('DEV_TEXT_SHAPE_UNSAFE_RESULT');
 process.stdout.write(JSON.stringify(result)+'\n');
 process.stdout.write('DEV_TEXT_SHAPE_DIAGNOSTIC_COMPLETE; no text or files written\n');
 if(result.currentTextBlockStructureObserved!==true)process.exitCode=2;
}
if(require.main===module)main().catch(_=>{
 process.stderr.write('DEV_TEXT_SHAPE_GET_UNAVAILABLE; no text or files written\n');
 process.exitCode=1;
});
module.exports={main};
