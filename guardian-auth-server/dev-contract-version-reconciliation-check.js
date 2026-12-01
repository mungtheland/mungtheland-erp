'use strict';
// One-shot offline version reconciliation. Never reads customer records,
// connects to Tally, saves a candidate, creates buckets or changes ERP policy.
// Optional local UTF-8 candidate is only compared; it is never accepted.
const fs=require('node:fs');
const path=require('node:path');
const {MAX_BYTES,assessDevContractVersionReconciliation}=
 require('./dev-contract-version-reconciliation-plan');
async function main(){
 const args=process.argv.slice(2);
 if(args.length!==0&&
    !(args.length===2&&args[0]==='--candidate'&&
      typeof args[1]==='string'&&args[1].length>0&&
      !/^(?:\\\\|\/\/|https?:|file:)/i.test(args[1])))
  throw Error('DEV_V11_LOCAL_CANDIDATE_ARGUMENTS_INVALID');
 const observationMarkdown=fs.readFileSync(
  path.join(__dirname,'DEV_TALLY_FORM_TERMS_OBSERVED_2026-12-01.md'),
  'utf8');
 let proposedV11Terms=null;
 if(args.length){
  const file=path.resolve(args[1]);
  const info=fs.statSync(file);
  if(!info.isFile()||info.size<1||info.size>MAX_BYTES)
   throw Error('DEV_V11_LOCAL_CANDIDATE_FILE_INVALID');
  proposedV11Terms=fs.readFileSync(file);
 }
 const result=assessDevContractVersionReconciliation({
  observationMarkdown,proposedV11Terms,
  initialNewSpendBudgetKrw:0
 });
 if(result.status!=='NEEDS_REVIEW'||result.writes!==0||
  result.initialNewSpendBudgetKrw!==0||
  result.deploymentAllowed!==false||
  result.contractSignedVerified!==false||
  result.paymentEligible!==false||result.passIssuable!==false)
  throw Error('DEV_V11_RECONCILIATION_UNSAFE_RESULT');
 process.stdout.write(JSON.stringify(result)+'\n');
 process.stdout.write(
  'DEV_V11_RECONCILIATION_OFFLINE_COMPLETE; no writes; deployment blocked\n');
 const expected=new Set([
  'DEV_V11_EXACT_TEXT_NOT_AVAILABLE',
  'DEV_V11_PROPOSAL_ARTICLES_MATCH_BUT_UNAPPROVED',
  'DEV_V11_PROPOSAL_ARTICLE_DIFFERENCES_REVIEW_REQUIRED'
 ]);
 if(!expected.has(result.reason))process.exitCode=2;
}
if(require.main===module)main().catch(_=>{
 process.stderr.write('DEV_V11_RECONCILIATION_OFFLINE_FAILED; no writes\n');
 process.exitCode=1;
});
module.exports={main};
