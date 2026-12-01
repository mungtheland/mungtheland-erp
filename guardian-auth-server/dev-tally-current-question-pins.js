'use strict';
// Current DEV Tally question ID/field UUID pins observed via authenticated
// GET /forms/OQGrdk/questions on 2026-12-01. Public schema identifiers only.
// NOT a webhook mapping, historical form revision or signed contract evidence.
const {FORM_ID}=require('./dev-tally-form-metadata-readonly');
const PINS=Object.freeze({
 contract:Object.freeze({questionId:'vE2g4D',fieldUuid:'ba2a4aa9-5d40-443d-af30-319654107791'}),
 safety:Object.freeze({questionId:'Kv0OLV',fieldUuid:'574d87eb-d367-4049-aa2e-bdd5d0ae10c4'}),
 disclosure:Object.freeze({questionId:'Lv0VXp',fieldUuid:'8db83b9f-8b76-4719-a8cb-738aec477f13'}),
 emergency:Object.freeze({questionId:'pRV5GB',fieldUuid:'a51d9d97-4183-492b-b047-397fac243f7e'}),
 privacy:Object.freeze({questionId:'1DEOMl',fieldUuid:'5c060e7e-9f5e-44ea-b23d-3f5f8fa92d5b'}),
 marketing:Object.freeze({questionId:'Mv5PLA',fieldUuid:'8e686e64-fc81-4e4a-ab78-189138154cb3'}),
 signature:Object.freeze({questionId:'JX0GLR',fieldUuid:'474d178c-8817-4417-9f1b-572cd89c1c25'}),
 signerName:Object.freeze({questionId:'gY4gL4',fieldUuid:'2dbf2b21-3f62-48ab-8dfb-e4df7f19a1a6'})
});
const KEYS=Object.freeze(Object.keys(PINS));
const denial=(reason,more={})=>Object.freeze({
 status:'NEEDS_REVIEW',reason,environment:'DEV',sourceFormId:FORM_ID,
 readOnly:true,writes:0,initialNewSpendBudgetKrw:0,
 currentQuestionPinsMatch:false,formSchemaDriftPresent:true,
 webhookFieldsMapped:false,webhookSignatureVerified:false,
 historicalFormRevisionVerified:false,signatureOriginalBytesVerified:false,
 displayedTermsAtSubmissionVerified:false,contractSignedVerified:false,
 paymentEligible:false,passIssuable:false,deploymentAllowed:false,...more
});
function assessDevCurrentQuestionPins(catalog){
 if(FORM_ID!=='OQGrdk'||!catalog||typeof catalog!=='object'||
  catalog.sourceFormId!==FORM_ID||
  catalog.reason!=='DEV_CURRENT_QUESTIONS_OBSERVED_ONLY'||
  catalog.status!=='NEEDS_REVIEW'||catalog.readOnly!==true||
  catalog.writes!==0||catalog.questionCatalogObserved!==true||
  catalog.questionIdsLinkedToCurrentForm!==true||
  catalog.webhookFieldsMapped!==false||
  !Array.isArray(catalog.currentQuestionCandidates)||
  catalog.currentQuestionCandidates.length!==KEYS.length||
  !Array.isArray(catalog.missingCategories)||
  catalog.missingCategories.length!==0||
  catalog.duplicateCategoryCount!==0||
  catalog.invalidQuestionCount!==0)
  return denial('DEV_CURRENT_QUESTION_CATALOG_NOT_AUTHENTICATED');
 const found=new Set(),seenIds=new Set(),seenUuid=new Set();
 for(const current of catalog.currentQuestionCandidates){
  if(!current||typeof current!=='object'||!KEYS.includes(current.category)||
    found.has(current.category))
   return denial('DEV_CURRENT_QUESTION_PIN_DUPLICATE_OR_UNKNOWN');
  found.add(current.category);
  const pin=PINS[current.category];
  const uuids=current.fieldUuids;
  if(current.questionId!==pin.questionId||
     !Array.isArray(uuids)||uuids.length!==1||
     uuids[0]!==pin.fieldUuid)
   return denial('DEV_CURRENT_QUESTION_PIN_MISMATCH',{
    driftCategory:current.category
   });
  if(seenIds.has(current.questionId)||seenUuid.has(uuids[0]))
   return denial('DEV_CURRENT_QUESTION_PIN_COLLISION');
  seenIds.add(current.questionId);seenUuid.add(uuids[0]);
 }
 if(KEYS.some(key=>!found.has(key)))
  return denial('DEV_CURRENT_QUESTION_PIN_MISSING');
 // Structural match to the current REST form metadata only.
 // Do not infer an actual webhook field key from question IDs or field UUIDs.
 return denial('DEV_CURRENT_QUESTION_PINS_MATCH_READONLY',{
  currentQuestionPinsMatch:true,formSchemaDriftPresent:false,
  recognizedPinnedCount:KEYS.length
 });
}
module.exports={FORM_ID,PINS,KEYS,assessDevCurrentQuestionPins};
