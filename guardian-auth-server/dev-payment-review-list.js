'use strict';
// DEV-only authenticated read projection for staff payment review.
// Never returns intakeLinkToken, phone numbers or payment credentials.
const {auditDevPaymentRows}=require('./dev-payment-link-audit');
const PAYMENT_SHEET='1bnBBzAEOKxk_YnSKKMpCL5iBYLT9-I8Op51N8W37Z2k';
const INTAKE_SHEET='1E0HjSRuAkiX1MNJBCllhewOH1kJ8pxHRHbVpccBFHnk';
const ID=/^[A-Za-z0-9._:-]{1,160}$/;
// Only fixed, non-sensitive diagnostic codes may enter the staff projection.
// Never expose token, raw file path or provider error message.
const TOKEN_DIAGNOSTIC_CODES=new Set([
 'TOKEN_FORMAT_INVALID','STORE_DIRECTORY_INVALID',
 'TOKEN_FILE_MISSING','TOKEN_FILE_UNREADABLE',
 'TOKEN_FILE_NOT_REGULAR','TOKEN_FILE_INVALID',
 'TOKEN_RECORD_INVALID','TOKEN_REVOKED',
 'RESERVATION_FILE_MISSING','RESERVATION_FILE_UNREADABLE',
 'RESERVATION_FILE_NOT_REGULAR','RESERVATION_FILE_INVALID',
 'RESERVATION_RECORD_INVALID','UNSPECIFIED',
 'INTAKE_SHEET_REFERENCE_MISSING_OR_DUPLICATE'
]);
const HEADERS={
 payment:{0:'Submission ID',2:'Submitted at',3:'intakeLinkToken',4:'보호자 성함',6:'반려견 이름',8:'어떤 서비스를 이용하시겠습니까?',9:'이용하실 상품을 선택해 주세요.',12:'유치원 일일권 이용 예정일을 선택해 주세요.'},
 intake:{0:'Submission ID',3:'보호자 성함을 입력해 주세요.',7:'반려견 이름을 입력해 주세요.'}
};
const textCell=(v,max=160)=>typeof v==='string'?v.slice(0,max):'';
function verifyHeaders(rows,schema,kind){
 if(!Array.isArray(rows)||!Array.isArray(rows[0])||
  Object.entries(schema).some(([col,title])=>rows[0][Number(col)]!==title))
  throw Error('DEV_'+kind+'_SCHEMA_MISMATCH');
}
function createDevPaymentReviewService({sheets,directory,auditFn=auditDevPaymentRows}={}){
 if(!sheets?.spreadsheets?.values?.get||typeof directory!=='string'||
  typeof auditFn!=='function')throw Error('DEV_PAYMENT_REVIEW_NOT_CONFIGURED');
 return Object.freeze({async list(){
  // Read once, then audit the EXACT same server-owned snapshots shown to staff.
  // This prevents a changing token or row value between separate Sheets reads.
  const [payment,intake]=await Promise.all([
   sheets.spreadsheets.values.get({spreadsheetId:PAYMENT_SHEET,range:"'DEV_결제서_응답'!A1:M1000"}),
   sheets.spreadsheets.values.get({spreadsheetId:INTAKE_SHEET,range:"'시트1'!A1:H1000"})
  ]);
  const p=payment?.data?.values,i=intake?.data?.values;
  verifyHeaders(p,HEADERS.payment,'PAYMENT');
  verifyHeaders(i,HEADERS.intake,'INTAKE');
  const verified=await auditFn({paymentRows:p,intakeRows:i,directory});
  if(!Array.isArray(verified)||verified.length!==p.length-1||
   p.slice(1).some((r,j)=>{
    const result=verified[j];
    return !Array.isArray(r)||!ID.test(r[0]||'')||!result||
     r[0]!==result.paymentSubmissionId||
     result.paymentEligible!==false||result.writes!==0||
     !['NEEDS_REVIEW','INTAKE_REFERENCE_FOUND'].includes(result.status)||
     typeof result.reason!=='string'||result.reason.length>80||
     (result.status==='INTAKE_REFERENCE_FOUND'&&
       (result.reason!=='VERIFIED_DEV_LINK'||!ID.test(result.intakeSubmissionId||'')))||
     (result.status==='NEEDS_REVIEW'&&result.intakeSubmissionId!=null);
   }))
   throw Error('DEV_PAYMENT_AUDIT_SNAPSHOT_MISMATCH');
  const intakes=new Map();
  for(const r of i.slice(1)){
   if(!Array.isArray(r)||!ID.test(r[0]||''))continue;
   const matches=intakes.get(r[0])||[];matches.push(r);intakes.set(r[0],matches);
  }
  const rows=p.slice(1).map((r,j)=>{
   const result=verified[j];
   const guardianName=textCell(r[4]),dogName=textCell(r[6]);
   let status=result.status==='INTAKE_REFERENCE_FOUND'?'INTAKE_REFERENCE_FOUND':'NEEDS_REVIEW';
   let reason=textCell(result.reason,80)||'UNVERIFIED';
   let intakeSubmissionId=null;
   let intakeGuardianName=null,intakeDogName=null;
   // Read-only categorization; never changes status or links a missing token.
   const linkDiagnostic=status==='NEEDS_REVIEW'&&
    ['TOKEN_UNVERIFIED','INTAKE_SUBMISSION_UNVERIFIED'].includes(reason)&&
    TOKEN_DIAGNOSTIC_CODES.has(result.diagnostic)?result.diagnostic:null;
   if(status==='INTAKE_REFERENCE_FOUND'){
    const matches=intakes.get(result.intakeSubmissionId)||[];
    if(matches.length!==1){status='NEEDS_REVIEW';reason='INTAKE_DETAILS_UNAVAILABLE';}
    else {
     const owner=textCell(matches[0][3]),dog=textCell(matches[0][7]);
     if(!guardianName||!dogName||!owner||!dog||
      guardianName!==owner||dogName!==dog){
      status='NEEDS_REVIEW';reason='PROFILE_FIELDS_MISMATCH';
     }else {
      intakeSubmissionId=result.intakeSubmissionId;
      intakeGuardianName=owner;intakeDogName=dog;
     }
    }
   }
   return Object.freeze({
    paymentSubmissionId:r[0],submittedAt:textCell(r[2],50),
    guardianName,dogName,service:textCell(r[8],80),
    product:textCell(r[9],80),usageDate:textCell(r[12],40),
    status,reason,linkDiagnostic,intakeSubmissionId,intakeGuardianName,
    intakeDogName,paymentEligible:false,writes:0
   });
  });
  return Object.freeze({environment:'DEV',readOnly:true,rows,writes:0});
 }});
}
function isLoopback(address){
 return ['127.0.0.1','::1','::ffff:127.0.0.1'].includes(address);
}
function createDevPaymentReviewHttpHandler({service,authenticatePartnerPayment,partnerSubjectIds,port=8787}={}){
 if(typeof service?.list!=='function'||typeof authenticatePartnerPayment!=='function'||
  !Array.isArray(partnerSubjectIds)||partnerSubjectIds.length!==2||
  new Set(partnerSubjectIds).size!==2||partnerSubjectIds.some(x=>!ID.test(x))||
  !Number.isInteger(port))throw Error('DEV_PAYMENT_REVIEW_HTTP_NOT_CONFIGURED');
 return async function handle(req,res){
  const send=(code,body)=>{
   res.writeHead(code,{'Content-Type':'application/json; charset=utf-8',
    'Cache-Control':'no-store','Pragma':'no-cache',
    'X-Content-Type-Options':'nosniff','Vary':'Authorization'});
   res.end(JSON.stringify(body));
  };
  if(!isLoopback(req?.socket?.remoteAddress)){send(403,{error:'LOCAL_ONLY'});return;}
  const allowedHosts=['localhost:'+port,'127.0.0.1:'+port];
  const host=req?.headers?.host;
  if(!allowedHosts.includes(host)){send(403,{error:'HOST_NOT_ALLOWED'});return;}
  const origin=req.headers.origin;
  if(origin&&origin!=='http://'+host){send(403,{error:'ORIGIN_NOT_ALLOWED'});return;}
  if(req.method!=='GET'){send(405,{error:'READ_ONLY'});return;}
  const bearer=/^Bearer ([^\s]+)$/.exec(req.headers.authorization||'');
  if(!bearer){send(401,{error:'AUTHENTICATION_REQUIRED'});return;}
  let principal;
  try{principal=await authenticatePartnerPayment(bearer[1]);}
  catch(_){send(403,{error:'ACCESS_DENIED'});return;}
  if(!principal||principal.verified!==true||principal.status!=='active'||
   principal.role!=='co-owner'||!partnerSubjectIds.includes(principal.subjectId)){
   send(403,{error:'ACCESS_DENIED'});return;
  }
  try{
   const result=await service.list();
   send(200,result);
  }catch(_){send(503,{error:'DEV_REVIEW_READ_UNAVAILABLE'});}
 };
}
module.exports={createDevPaymentReviewService,createDevPaymentReviewHttpHandler};
