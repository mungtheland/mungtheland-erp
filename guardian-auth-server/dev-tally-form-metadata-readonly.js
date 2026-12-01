'use strict';
// DEV form metadata inspection ONLY. May be composed with a fixed GET request.
// NEVER sends POST/PATCH/DELETE, reads submissions, stores tokens or authorizes
// use of a Tally form, contract, signature or ERP checkout.
const PROJECT='mungtheland-guardian-test';
const FORM_ID='OQGrdk';
const API_PATH='/forms/'+FORM_ID;
const API_VERSION='2025-02-01';
const SAFE_ID=/^[A-Za-z0-9_-]{5,160}$/;
const report=(reason,summary={})=>Object.freeze({
 status:'NEEDS_REVIEW',reason,environment:'DEV',
 readOnly:true,writes:0,initialNewSpendBudgetKrw:0,
 sourceFormId:FORM_ID,productionFormUntouched:true,
 formGetAuthenticated:false,
 currentFormSchemaObserved:false,
 actualWebhookFieldKeysVerified:false,
 historicalSubmissionFormRevisionVerified:false,
 displayedContractTermsAtSubmissionVerified:false,
 signatureOriginalBytesVerified:false,
 contractSignedVerified:false,erpApproved:false,paymentEligible:false,
 passIssuable:false,deploymentAllowed:false,...summary
});
function inspectDevTallyFormMetadata(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))
  return report('DEV_FORM_API_RESPONSE_INVALID');
 const form=raw.data&&typeof raw.data==='object'&&
  !Array.isArray(raw.data)&&Array.isArray(raw.data.blocks)?raw.data:raw;
 if((form.formId||form.id)!==FORM_ID||
   !Array.isArray(form.blocks)||form.blocks.length>2500||
   form.blocks.length===0)
  return report('DEV_FORM_ID_OR_BLOCKS_UNVERIFIED');
 const ids=new Set(),types={},groups=new Map();
 let invalidBlocks=0,requiredSignatureBlocks=0,signatureBlocks=0;
 for(const block of form.blocks){
  if(!block||typeof block!=='object'||Array.isArray(block)||
    !SAFE_ID.test(block.uuid||'')||ids.has(block.uuid)||
    typeof block.type!=='string'||block.type.length>64){
   invalidBlocks++;continue;
  }
  ids.add(block.uuid);
  types[block.type]=(types[block.type]||0)+1;
  const groupId=SAFE_ID.test(block.groupUuid||'')?block.groupUuid:block.uuid;
  const group=groups.get(groupId)||{groupUuid:groupId,question:false,
   checkbox:false,signature:false,inputText:false,
   anyRequired:false};
  if(block.type==='QUESTION')group.question=true;
  if(block.type==='CHECKBOX')group.checkbox=true;
  if(block.type==='INPUT_TEXT')group.inputText=true;
  if(block.type==='SIGNATURE'){
   group.signature=true;signatureBlocks++;
   if(block.payload?.isRequired===true)requiredSignatureBlocks++;
  }
  group.anyRequired=group.anyRequired||
   block.payload?.isRequired===true;
  groups.set(groupId,group);
 }
 if(invalidBlocks||signatureBlocks===0)
  return report('DEV_FORM_BLOCK_ID_OR_SIGNATURE_UNVERIFIED',{
   totalBlocks:form.blocks.length,invalidBlocks,signatureBlocks
  });
 const consentCandidates=[...groups.values()].filter(g=>g.checkbox);
 const signatureCandidates=[...groups.values()].filter(g=>g.signature);
 const inputTextCandidates=[...groups.values()].filter(g=>g.inputText);
 // Even a genuine authenticated GET /forms is only current form structure.
 // GROUP UUIDS MAY NOT be the webhook 'question_*' key. Do not auto-map!
 return report('DEV_FORM_BLOCKS_OBSERVED_KEYS_NOT_PROVIDER_SUBMISSION_PROOF',{
  formGetAuthenticated:true,currentFormSchemaObserved:true,
  totalBlocks:form.blocks.length,
  totalGroups:groups.size,
  requiredSignatureBlocks,
  signatureGroupCandidates:signatureCandidates.map(g=>Object.freeze({
   groupUuid:g.groupUuid,required:g.anyRequired
  })),
  checkboxGroupCandidates:consentCandidates.map(g=>Object.freeze({
   groupUuid:g.groupUuid,required:g.anyRequired
  })),
  inputTextGroupCount:inputTextCandidates.length,
  questionGroupCount:[...groups.values()].filter(g=>g.question).length,
  // Candidate UUIDs are form block IDs, not verified webhook field keys.
  candidateIdsAreNotWebhookFieldKeys:true
 });
}
async function inspectDevFormWithReadOnlyGet({get,apiKey,projectId=PROJECT}={}){
 if(projectId!==PROJECT||typeof get!=='function'||
   typeof apiKey!=='string'||apiKey.length<12||apiKey.length>4096||
   /[\r\n]/.test(apiKey))
  return report('DEV_FORM_API_KEY_OR_READER_NOT_CONFIGURED');
 let response;
 try{
  response=await get({
   method:'GET',hostname:'api.tally.so',path:API_PATH,
   headers:Object.freeze({
    Authorization:'Bearer '+apiKey,
    'tally-version':API_VERSION,
    Accept:'application/json'
   })
  });
 }catch(_){return report('DEV_FORM_API_READ_UNAVAILABLE');}
 if(!response||response.statusCode!==200||!response.body||
    (typeof response.body==='string'&&response.body.length>2*1024*1024))
  return report('DEV_FORM_API_NON_SUCCESS');
 try{
  const form=typeof response.body==='string'?JSON.parse(response.body):response.body;
  return inspectDevTallyFormMetadata(form);
 }catch(_){return report('DEV_FORM_API_RESPONSE_INVALID');}
}
module.exports={PROJECT,FORM_ID,API_PATH,API_VERSION,
 inspectDevTallyFormMetadata,inspectDevFormWithReadOnlyGet};
