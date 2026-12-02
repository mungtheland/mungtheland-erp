'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {mkdtempSync,chmodSync,rmSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {openManualOpeningLedger}=require('./manual-opening-ledger');
const {createManualOpeningReview}=require('./manual-opening-review');

const local={skip:process.platform==='win32'};
const checks={termsAndVersion:true,requiredConsents:true,signerAndIdentity:true,signedCopy:true};
const contract={applicationId:'APP-A',copyRef:'COPY-A',checks};
const receipt={applicationId:'APP-A',method:'BANK_TRANSFER',reference:'RECEIPT-A',
 amount:9500,independentSource:'BANK_STATEMENT'};
const owners=['OWNER-A','OWNER-B'];
function service(ledger,opts={}){
 return createManualOpeningReview({
  ledger,partnerSubjectIds:owners,now:()=> '2026-12-06T15:00:00.000Z',
  authenticate:async token=>({verified:true,role:'co-owner',status:'active',subjectId:token}),
  readApplication:async applicationId=>({applicationId,status:'APPROVED',identityCheck:'MATCHED',
   dogId:'DOG-'+applicationId}),
  readRestrictedCopy:async copyRef=>({copyRef,applicationId:copyRef==='COPY-A'?'APP-A':'APP-B',
   version:'1.1',effectiveDate:'2026-12-07',restrictionVerified:true,mimeType:'application/pdf',
   bytes:Buffer.from('%PDF-1.7\nSYNTHETIC '+copyRef+'\n%%EOF\n')}),
  readPricing:async()=>({
   catalogSnapshot:{productId:'TEST-PASS',catalogVersion:1,baseAmount:10000,approvalStatus:'APPROVED',source:'SERVER_CATALOG'},
   applicationAt:'2026-12-06T15:00:00.000Z',
   discounts:{companionAdmission:{sourceStatus:'SERVER_VERIFIED',eligible:false},
    multiDog:{sourceStatus:'SERVER_VERIFIED',eligible:false},
    openHouse:{sourceStatus:'SERVER_VERIFIED',eligible:true,eventAt:'2026-12-02T00:00:00Z',
     staffApprovalStatus:'APPROVED',staffApprovalReference:'STAFF-TEST'}}
  }),...opts
 });
}
async function run(fn){
 const directory=mkdtempSync(join(tmpdir(),'manual-opening-test-'));
 try{await fn(directory);}finally{rmSync(directory,{recursive:true,force:true});}
}

test('co-owner records restricted copy and approved independent receipt with durable retry rules',local,()=>run(async directory=>{
 const ledger=openManualOpeningLedger({directory});
 try{
  const review=service(ledger);
  assert.equal((await review.confirmPayment('OWNER-A',receipt)).reason,'MANUAL_CONTRACT_CONFIRMATION_REQUIRED');
  assert.equal((await review.confirmContract('OTHER',contract)).reason,'CO_OWNER_REQUIRED');
  assert.equal((await review.confirmContract('OWNER-A',{...contract,checks:{}})).reason,'MANUAL_CONTRACT_CHECKS_REQUIRED');
  const early=service(ledger,{now:()=> '2026-12-06T14:59:59.999Z'});
  assert.equal((await early.confirmContract('OWNER-A',contract)).reason,'CONTRACT_EFFECTIVE_DATE_PENDING');
  assert.equal((await review.confirmContract('OWNER-A',contract)).status,'CONTRACT_REVIEW_RECORDED');
  assert.equal((await review.confirmPayment('OWNER-A',{...receipt,amount:10000})).reason,'APPROVED_AMOUNT_MISMATCH');
  assert.equal((await review.confirmPayment('OWNER-A',{...receipt,independentSource:'FORM'})).reason,
   'INDEPENDENT_RECEIPT_REFERENCE_REQUIRED');
  assert.deepEqual(await review.confirmPayment('OWNER-A',receipt),{
   status:'PAYMENT_REVIEW_RECORDED',passIssued:false
  });
  await review.confirmContract('OWNER-B',{...contract,applicationId:'APP-B',copyRef:'COPY-B'});
  assert.equal((await review.confirmPayment('OWNER-B',{...receipt,applicationId:'APP-B',
   reference:'receipt-a',method:'CARD_TERMINAL',independentSource:'CARD_TERMINAL_RECORD'})).reason,
   'PAYMENT_REVIEW_CONFLICT_REQUIRES_RECONCILIATION');
 }finally{ledger.close();}
 const reopened=openManualOpeningLedger({directory});
 try{
  const review=service(reopened);
  assert.equal((await review.confirmContract('OWNER-B',contract)).status,'CONTRACT_REVIEW_ALREADY_RECORDED');
  assert.equal((await review.confirmPayment('OWNER-B',receipt)).status,'PAYMENT_REVIEW_ALREADY_RECORDED');
 }finally{reopened.close();}
 const db=new DatabaseSync(join(directory,'manual-opening.sqlite'),{readOnly:true});
 try{
  assert.equal(db.prepare('SELECT actor FROM manual_payment_review').get().actor,'OWNER-A');
  assert.equal(db.prepare('SELECT count(*) AS count FROM manual_payment_review').get().count,1);
 }finally{db.close();}
}));

test('unsafe directory and altered archived bytes fail closed',local,()=>run(async directory=>{
 chmodSync(directory,0o750);
 assert.throws(()=>openManualOpeningLedger({directory}),/PRIVATE_DIRECTORY/);
 chmodSync(directory,0o700);
 const ledger=openManualOpeningLedger({directory});
 const review=service(ledger);
 try{
  await review.confirmContract('OWNER-A',contract);
  const peer=new DatabaseSync(join(directory,'manual-opening.sqlite'));
  try{peer.exec("UPDATE manual_contract_review SET copy=x'0001'");}finally{peer.close();}
  assert.equal((await review.confirmPayment('OWNER-A',receipt)).reason,'MANUAL_CONTRACT_CONFIRMATION_REQUIRED');
 }finally{ledger.close();}
}));

test('daily checklist publishes once after checkout and is visible only to the current guardian',local,()=>run(async directory=>{
 const {createManualOpeningDiary}=require('./manual-opening-diary');
 const ledger=openManualOpeningLedger({directory});
 let booking={bookingId:'BOOK-A',customerId:'GUARDIAN-A',state:'등원 중',
  checkInAt:'2026-12-07T01:00:00Z',checkOutAt:'2026-12-07T02:00:00Z'};
 const diary=createManualOpeningDiary({
  ledger,authenticateStaff:async token=>({status:'active',staffId:'STAFF-A',role:token}),
  authenticateGuardian:async token=>({role:'guardian',customerId:token}),
  readBooking:async()=>booking
 });
 const input={bookingId:'BOOK-A',checklist:{meal:'완료',stool:'정상',condition:'좋음',activities:['휴식']}};
 try{
  assert.equal((await diary.publish('staff',input)).status,'UNAVAILABLE');
  booking={...booking,state:'하원 완료'};
  assert.equal((await diary.publish('guardian',input)).status,'UNAVAILABLE');
  assert.equal((await diary.read('GUARDIAN-A',input)).status,'UNAVAILABLE');
  assert.equal((await diary.publish('staff',input)).status,'PUBLISHED');
  assert.equal((await diary.publish('staff',input)).status,'ALREADY_PUBLISHED');
  assert.equal((await diary.publish('staff',{...input,checklist:{...input.checklist,meal:'안 먹음'}})).status,
   'REVIEW_REQUIRED');
  assert.equal((await diary.read('GUARDIAN-A',input)).report.meal,'완료');
  assert.equal((await diary.read('GUARDIAN-B',input)).status,'UNAVAILABLE');
  booking={...booking,customerId:'GUARDIAN-B'};
  assert.equal((await diary.read('GUARDIAN-A',input)).status,'UNAVAILABLE');
  assert.equal((await diary.read('GUARDIAN-B',input)).status,'UNAVAILABLE');
 }finally{ledger.close();}
}));
