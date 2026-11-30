'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createVerifiedPaymentErpReaders}=require('./tally-payment-verified-erp-readers');
function fixture(opts={}){
 let contractReads=0;
 const readers=createVerifiedPaymentErpReaders({
  findByPaymentSubmission:async()=>opts.legacy?{source:'TALLY_DEV',status:'APPROVED',applicationId:'APP-1'}:
   {source:'TRUSTED_ERP',status:'APPROVED',sourceSubmissionId:opts.wrong?'OTHER':'xVG4R95',
    submissionMappingVerified:!opts.unverified,applicationId:'APP-1',contractId:'CON-1',
    intakeSubmissionId:opts.missingIntake?undefined:'INTAKE-1'},
  findSignedContract:async()=>{contractReads++;return {source:'TRUSTED_ERP',status:'SIGNED',
   applicationId:'APP-1',contractId:opts.conflict?'CON-OTHER':'CON-1'};}
 });
 return {readers,getContractReads:()=>contractReads};
}
test('verified payment submission and contract read successfully',async()=>{
 const f=fixture();const app=await f.readers.loadApplication('xVG4R95');
 assert.equal(app.submissionMappingVerified,true);
 assert.equal(app.intakeSubmissionId,'INTAKE-1');
 const contract=await f.readers.loadContract(app.applicationId);
 assert.equal(contract.contractId,app.contractId);
});
test('legacy intake ledger cannot become verified payment mapping',async()=>{
 const f=fixture({legacy:true});assert.equal(await f.readers.loadApplication('xVG4R95'),null);
 assert.equal(f.getContractReads(),0);
});
test('wrong or unverified payment submission mapping rejected',async()=>{
 assert.equal(await fixture({wrong:true}).readers.loadApplication('xVG4R95'),null);
 assert.equal(await fixture({unverified:true}).readers.loadApplication('xVG4R95'),null);
});
test('invalid ID never reaches trusted reader',async()=>{
 assert.equal(await fixture().readers.loadApplication('not valid'),null);
});
test('mismatched contract is exposed to preflight for rejection',async()=>{
 const f=fixture({conflict:true});const app=await f.readers.loadApplication('xVG4R95');
 const contract=await f.readers.loadContract(app.applicationId);
 assert.notEqual(contract.contractId,app.contractId);
});

test('missing verified intake submission ID is rejected',async()=>{
 assert.equal(await fixture({missingIntake:true}).readers.loadApplication('xVG4R95'),null);
});
