'use strict';

const {createHash}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {isDeepStrictEqual}=require('node:util');
const {FORM_ID,EFFECTIVE_DATE,CONSENTS}=require('./dev-contract-evidence-linkage-plan');
const manifest=require('./DEV_CONTRACT_V11_REFERENCE_DIGESTS_2026-12-02.json');
const snapshotPath=join(__dirname,'DEV_CONTRACT_V11_REPORTED_REFERENCE_2026-12-02.json');
// Independent code anchor prevents replacing the snapshot and its manifest together.
const snapshotSha256='d64ed09d6b40c358ea225e1d3988c1a7d9d43be640355bdfd23082b1241f1f29';

const sha256=value=>createHash('sha256').update(value).digest('hex');

function verifyDevContractV11Reference(snapshot=readFileSync(snapshotPath),expected=manifest){
 if(!Buffer.isBuffer(snapshot)||snapshot.length>256*1024)
  throw Error('DEV_CONTRACT_REFERENCE_BYTES_INVALID');
 const serialized=snapshot.toString('utf8');
 if(!Buffer.from(serialized).equals(snapshot)||serialized.includes('\r'))
  throw Error('DEV_CONTRACT_REFERENCE_ENCODING_INVALID');
 const ref=JSON.parse(serialized);
 if(ref?.schema!=='DEV_CONTRACT_REPORTED_TEXT_REFERENCE_V1'||
    ref.version!=='1.1'||ref.effectiveDate!==EFFECTIVE_DATE||ref.sourceFormSlug!==FORM_ID||
    ref.source!=='OPERATOR_SUPPLIED_WORK_REPORT'||ref.providerRevisionId!==null||
    ref.approvedPin!==false)
  throw Error('DEV_CONTRACT_REFERENCE_METADATA_MISMATCH');
 const terms=ref.termsText;
 if(typeof terms!=='string'||!terms.endsWith('\n')||terms.endsWith('\n\n'))
  throw Error('DEV_CONTRACT_REFERENCE_TERMS_INVALID');
 const articles=terms.slice(0,-1).split('\n\n');
 if(articles.length!==8||articles.some((article,index)=>!article.startsWith(`제${index+1}조 (`)))
  throw Error('DEV_CONTRACT_REFERENCE_ARTICLES_INVALID');
 const validPrompt=field=>field?.requiredObserved===true&&
  typeof field.prompt==='string'&&field.prompt.trim().length>0;
 if(!Array.isArray(ref.consents)||ref.consents.length!==CONSENTS.length||
    ref.consents.some((field,index)=>!validPrompt(field)||field.key!==CONSENTS[index]||
     typeof field.option!=='string'||!field.option.trim())||
    !validPrompt(ref.signature)||!validPrompt(ref.signerName))
  throw Error('DEV_CONTRACT_REFERENCE_FIELDS_INVALID');

 const computed={
  termsSha256:sha256(terms),
  termsByteLength:Buffer.byteLength(terms),
  snapshotFileSha256:sha256(snapshot),
  articleSha256:articles.map((article,index)=>({article:index+1,sha256:sha256(article)})),
  consentPromptHashes:ref.consents.map(({key,prompt,option})=>({
   key,promptSha256:sha256(prompt),optionSha256:sha256(option)
  })),
  signaturePromptSha256:sha256(ref.signature.prompt),
  signerNamePromptSha256:sha256(ref.signerName.prompt)
 };
 if(expected?.schema!=='DEV_CONTRACT_REFERENCE_DIGESTS_V1'||expected.encoding!=='UTF-8'||
    expected.lineEndings!=='LF'||expected.approvedPin!==false||
    expected.providerOriginalVerified!==false||expected.submissionTimeVerified!==false)
  throw Error('DEV_CONTRACT_MANIFEST_METADATA_MISMATCH');
 for(const [key,value] of Object.entries(computed)){
  if(!isDeepStrictEqual(value,expected[key]))
   throw Error(`DEV_CONTRACT_REFERENCE_DIGEST_MISMATCH:${key}`);
 }
 if(computed.snapshotFileSha256!==snapshotSha256)
  throw Error('DEV_CONTRACT_REFERENCE_PIN_MISMATCH');
 return Object.freeze({
  status:'REPORTED_REFERENCE_MATCH_ONLY',hashCount:22,
  termsSha256:computed.termsSha256,approvedPin:false,submissionTimeVerified:false
 });
}

if(require.main===module)console.log(verifyDevContractV11Reference());
module.exports={verifyDevContractV11Reference};
