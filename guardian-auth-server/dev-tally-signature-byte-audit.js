'use strict';
// Bounded DEV-only original Tally signature byte measurement, no persistence.
// Fetches only allowlisted HTTPS storage.tally.so PNG/JPEG/WebP references.
const {createDevSignatureByteReadiness}=require('./dev-tally-signature-byte-readiness');
const PROJECT='mungtheland-guardian-test';
const ID=/^[A-Za-z0-9._:-]{1,160}$/;
async function main(){
 if(process.env.GOOGLE_CLOUD_PROJECT!==PROJECT)throw Error('DEV_PROJECT_REQUIRED');
 const id=process.argv[2];
 if(process.argv.length!==3||!ID.test(id||''))throw Error('DEV_INTAKE_ID_REQUIRED');
 const {google}=require('googleapis');
 const auth=new google.auth.GoogleAuth({scopes:['https://www.googleapis.com/auth/spreadsheets.readonly']});
 const sheets=google.sheets({version:'v4',auth});
 const audit=createDevSignatureByteReadiness({sheets});
 const output=await audit.inspect(id);
 if(output.status!=='NEEDS_REVIEW'||output.writes!==0||output.readOnly!==true||
  output.contractSignedVerified!==false||output.paymentEligible!==false||
  output.passIssuable!==false||output.signatureOriginalArchived!==false)
  throw Error('DEV_SIGNATURE_AUDIT_UNSAFE_RESULT');
 process.stdout.write(JSON.stringify(output)+'\n');
 process.stdout.write('DEV_SIGNATURE_SOURCE_AUDIT_COMPLETE; no writes\n');
}
if(require.main===module)main().catch(e=>{
 const raw=String(e?.message||'');
 const safe=/^DEV_[A-Z0-9_]+$/.test(raw)?raw:'DEV_SIGNATURE_AUDIT_FAILED';
 process.stderr.write('DEV_SIGNATURE_AUDIT_FAILED '+safe+'\n');
 process.exitCode=1;
});
module.exports={main};
