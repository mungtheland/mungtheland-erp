'use strict';
// Unwired, pure parser for the TEST ONLY V2 source. No I/O, no live credentials,
// no token issuance or consumption. Two-key answer shape is a hypothesis
// until the first authorized V2 submission is independently observed.
const {INTAKE_FORM_ID}=require('./dev-tally-test-only-pair-readonly');
const PAYMENT_FORM_ID='OQ5zYk';
const NAMES=Object.freeze(['testIntakeSubmissionId','testLinkToken']);
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const own=(x,k)=>Object.prototype.hasOwnProperty.call(x,k);
const id=x=>typeof x==='string'&&x.length>0&&x.length<=160&&!/[^A-Za-z0-9_-]/.test(x);
const token=x=>typeof x==='string'&&x.length===43&&!/[^A-Za-z0-9_-]/.test(x);
const active=x=>x.isDeleted===undefined||x.isDeleted===false;
const bound=(x,f)=>x.formId===undefined||x.formId===f;
const report=(reason,details={})=>Object.freeze({
 status:'NEEDS_REVIEW',reason,environment:'DEV_TEST_ONLY',sourcePaymentFormId:PAYMENT_FORM_ID,
 readOnly:true,writes:0,newSpendKrw:0,noRawSourceValuesReturned:true,
 candidateShapeMatched:false,tallySourceReferenceMatched:false,
 liveTokenAnswerMappingVerified:false,referenceWasIssuedByServerVerified:false,
 referenceTamperProof:false,referenceReplayProtected:false,
 authenticatedCoOwnerVerified:false,legallyValidContractVerified:false,
 independentSettlementVerified:false,erpApproved:false,paymentEligible:false,
 passIssuable:false,deploymentAllowed:false,...details
});
function parent(questions){
 if(!Array.isArray(questions)||questions.length===0||questions.length>2000||
    questions.some(q=>!obj(q)))return null;
 const hits=NAMES.map(name=>questions.flatMap(q=>Array.isArray(q.fields)?
  q.fields.filter(f=>obj(f)&&f.title===name).map(f=>({q,f})):[]));
 if(hits.some(a=>a.length!==1))return null;
 const [a,b]=hits.map(x=>x[0]),q=a.q;
 if(q!==b.q||q.type!=='HIDDEN_FIELDS'||!active(q)||!bound(q,PAYMENT_FORM_ID)||
   !id(q.id)||questions.filter(x=>x.id===q.id).length!==1||
   q.fields.length!==2||!id(a.f.uuid)||!id(b.f.uuid)||a.f.uuid===b.f.uuid||
   [a.f,b.f].some(f=>!active(f)||!bound(f,PAYMENT_FORM_ID)))return null;
 if(questions.some(x=>x!==q&&
  (NAMES.includes(x.title)||NAMES.includes(x.name)||
   (Array.isArray(x.fields)&&x.fields.some(f=>obj(f)&&NAMES.includes(f.name))))))return null;
 return {questionId:q.id,uuids:[a.f.uuid,b.f.uuid]};
}
function submission(page,form){
 if(!obj(page)||page.page!==1||page.hasMore!==false||
   !Array.isArray(page.submissions)||page.submissions.length!==1||
   (page.total!==undefined&&page.total!==1))return null;
 const s=page.submissions[0];
 if(!obj(s)||s.formId!==form||s.isCompleted!==true||!id(s.id)||
   typeof s.submittedAt!=='string'||!Array.isArray(s.responses)||s.responses.length>300)return null;
 // REST timestamps must carry an explicit timezone.
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(s.submittedAt))return null;
 const time=Date.parse(s.submittedAt);
 if(!Number.isSafeInteger(time)||time<0)return null;
 const seen=new Set();
 for(const r of s.responses){
  if(!obj(r)||!id(r.questionId)||seen.has(r.questionId)||
   !bound(r,form)||(r.submissionId!==undefined&&r.submissionId!==s.id))return null;
  seen.add(r.questionId);
 }
 return {s,time};
}
// Private server-side candidate data. Never serialize it into a public report.
// A parsed candidate is NOT an authenticated REST read or issued-token proof.
function parseV2Candidate({catalog,intakePage,paymentPage}={}){
 const a=submission(intakePage,INTAKE_FORM_ID);
 if(!a)return {reason:'V2_INTAKE_SOURCE_INVALID'};
 const b=submission(paymentPage,PAYMENT_FORM_ID);
 if(!b)return {reason:'V2_PAYMENT_SOURCE_INVALID'};
 if(b.time<a.time)return {reason:'V2_PAYMENT_PRECEDES_INTAKE'};
 const current=parent(catalog?.questions),observed=parent(paymentPage.questions);
 if(!current||!observed)return {reason:'V2_HIDDEN_SCHEMA_INVALID'};
 if(current.questionId!==observed.questionId||
   current.uuids.some((x,i)=>x!==observed.uuids[i]))return {reason:'V2_SCHEMA_DRIFT'};
 const responses=b.s.responses.filter(x=>x.questionId===observed.questionId);
 if(responses.length!==1)return {reason:'V2_HIDDEN_RESPONSE_MISSING'};
 const answer=responses[0].answer;
 if(!obj(answer)||Object.keys(answer).length!==2||NAMES.some(n=>!own(answer,n))||
   !id(answer[NAMES[0]])||!token(answer[NAMES[1]]))return {reason:'V2_ANSWER_SHAPE_INVALID'};
 if(answer[NAMES[0]]!==a.s.id)return {reason:'V2_INTAKE_REFERENCE_MISMATCH'};
 return {reason:'V2_CANDIDATE_PARSED',candidate:Object.freeze({
  environment:'DEV_TEST_ONLY',formId:PAYMENT_FORM_ID,submissionId:b.s.id,
  isCompleted:true,submittedAtMs:b.time,intakeSubmissionId:a.s.id,
  linkToken:answer[NAMES[1]],questionId:current.questionId,
  fieldUuids:Object.freeze([...current.uuids])
 })};
}
function inspectV2Candidate(input){
 const parsed=parseV2Candidate(input);
 return report(parsed.reason,parsed.candidate?{
  candidateShapeMatched:true,tallySourceReferenceMatched:true,
  sourceIntakeCount:1,sourcePaymentCount:1,hiddenFieldCount:2
 }:{});
}
// Private pre-issuance input, based on the same strict metadata and intake parser.
function parseV2IssueBaseline({catalog,intakePage,paymentPage}={}){
 const a=submission(intakePage,INTAKE_FORM_ID);
 if(!a||a.time<Date.parse('2026-12-01T15:00:00Z')||
  a.time>=Date.parse('2026-12-02T15:00:00Z'))return {reason:'V2_INTAKE_SOURCE_INVALID'};
 const current=parent(catalog?.questions);
 if(!current)return {reason:'V2_HIDDEN_SCHEMA_INVALID'};
 if(!obj(paymentPage)||paymentPage.page!==1||paymentPage.hasMore!==false||
  !Array.isArray(paymentPage.submissions)||paymentPage.submissions.length!==0||
  (paymentPage.total!==undefined&&paymentPage.total!==0))return {reason:'V2_EMPTY_BASELINE_UNVERIFIED'};
 // Empty submissions endpoints may omit question metadata. If provided, verify it.
 if(paymentPage.questions!==undefined&&
  !(Array.isArray(paymentPage.questions)&&paymentPage.questions.length===0)){
  const observed=parent(paymentPage.questions);
  if(!observed||observed.questionId!==current.questionId||
   current.uuids.some((x,i)=>x!==observed.uuids[i]))return {reason:'V2_SCHEMA_DRIFT'};
 }
 return {reason:'V2_ISSUE_BASELINE_PARSED',candidate:Object.freeze({
  intakeSubmissionId:a.s.id,intakeSubmittedAtMs:a.time,
  intakeFormId:INTAKE_FORM_ID,paymentFormId:PAYMENT_FORM_ID,
  questionId:current.questionId,fieldUuids:Object.freeze([...current.uuids])
 })};
}
module.exports={PAYMENT_FORM_ID,NAMES,parseV2Candidate,inspectV2Candidate,parseV2IssueBaseline};
