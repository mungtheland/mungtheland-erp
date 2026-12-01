'use strict';
// Single-purpose DEV-only no-write ERP mapping readiness CLI.
// Uses a fixed DEV Sheets ID and readonly OAuth scope. No app/contract edits.
const {createDevErpMappingReadiness}=require('./dev-erp-mapping-readiness');
const DEV_PROJECT='mungtheland-guardian-test';
const ID=/^[A-Za-z0-9._:-]{1,160}$/;
async function main(){
 if(process.env.GOOGLE_CLOUD_PROJECT!==DEV_PROJECT)
  throw Error('DEV_GOOGLE_PROJECT_REQUIRED');
 if(process.argv.length!==3||!ID.test(process.argv[2]))
  throw Error('DEV_PAYMENT_SUBMISSION_ID_REQUIRED');
 const {google}=require('googleapis');
 const auth=new google.auth.GoogleAuth({
  scopes:['https://www.googleapis.com/auth/spreadsheets.readonly']
 });
 const sheets=google.sheets({version:'v4',auth});
 const result=await createDevErpMappingReadiness({sheets}).inspect(process.argv[2]);
 if(!result||result.readOnly!==true||result.writes!==0||
  result.paymentEligible!==false||result.passIssuable!==false||
  result.erpApproved!==false||result.signedContractVerified!==false)
  throw Error('DEV_ERP_READINESS_RESULT_UNSAFE');
 process.stdout.write(JSON.stringify(result)+'\n');
 process.stdout.write('DEV_ERP_MAPPING_READINESS_COMPLETE; no writes\n');
}
if(require.main===module)main().catch(e=>{
 const safe=/^DEV_[A-Z0-9_]+$/.test(String(e?.message))?
  e.message:'DEV_ERP_MAPPING_AUDIT_FAILED';
 process.stderr.write('DEV_ERP_MAPPING_AUDIT_FAILED '+safe+'\n');
 process.exitCode=1;
});
module.exports={main};
