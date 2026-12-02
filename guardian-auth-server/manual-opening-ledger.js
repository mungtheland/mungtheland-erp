'use strict';

const {DatabaseSync}=require('node:sqlite');
const {chmodSync,lstatSync,realpathSync}=require('node:fs');
const {isAbsolute,join}=require('node:path');
const {createHash}=require('node:crypto');

function openManualOpeningLedger({directory}={}){
 // Use an operator provisioned private directory on the host. Windows needs
 // a separately verified ACL adapter before real data can be stored.
 if(process.platform==='win32'||typeof directory!=='string'||!isAbsolute(directory))
  throw Error('MANUAL_OPENING_PRIVATE_DIRECTORY_REQUIRED');
 const dir=lstatSync(directory);
 if(!dir.isDirectory()||dir.uid!==process.getuid()||(dir.mode&0o077)!==0)
  throw Error('MANUAL_OPENING_PRIVATE_DIRECTORY_REQUIRED');
 const path=join(realpathSync(directory),'manual-opening.sqlite');
 const existing=lstatSync(path,{throwIfNoEntry:false});
 if(existing&&(!existing.isFile()||existing.nlink!==1||
    existing.uid!==process.getuid()||(existing.mode&0o077)!==0))
  throw Error('MANUAL_OPENING_PRIVATE_DATABASE_REQUIRED');
 const db=new DatabaseSync(path);
 try{
  // Before storing data ensure the freshly created file is also owner-only.
  chmodSync(path,0o600);
  db.exec(`
   PRAGMA busy_timeout=5000;
   PRAGMA foreign_keys=ON;
   PRAGMA synchronous=FULL;
   CREATE TABLE IF NOT EXISTS manual_contract_review (
    application_id TEXT PRIMARY KEY NOT NULL,
    dog_id TEXT NOT NULL, actor TEXT NOT NULL, copy_ref TEXT UNIQUE NOT NULL,
    copy_sha256 TEXT UNIQUE NOT NULL, copy BLOB NOT NULL,
    version TEXT NOT NULL, reviewed_at TEXT NOT NULL, checks TEXT NOT NULL
   ) STRICT;
   CREATE TABLE IF NOT EXISTS manual_payment_review (
    application_id TEXT PRIMARY KEY NOT NULL REFERENCES manual_contract_review(application_id),
    actor TEXT NOT NULL, method TEXT NOT NULL, receipt_ref TEXT UNIQUE NOT NULL,
    amount INTEGER NOT NULL CHECK (amount>0), pricing TEXT NOT NULL, reviewed_at TEXT NOT NULL,
    source TEXT NOT NULL
   ) STRICT;
   CREATE TABLE IF NOT EXISTS manual_guardian_diary (
    booking_id TEXT PRIMARY KEY NOT NULL, customer_id TEXT NOT NULL,
    staff_id TEXT NOT NULL, report TEXT NOT NULL, published_at TEXT NOT NULL
   ) STRICT;
  `);
  const contract=db.prepare('SELECT * FROM manual_contract_review WHERE application_id=?');
  const insertContract=db.prepare('INSERT INTO manual_contract_review VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING');
  const payment=db.prepare('SELECT * FROM manual_payment_review WHERE application_id=?');
  const insertPayment=db.prepare('INSERT INTO manual_payment_review VALUES (?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING');
  const diary=db.prepare('SELECT * FROM manual_guardian_diary WHERE booking_id=? AND customer_id=?');
  const publish=db.prepare('INSERT INTO manual_guardian_diary VALUES (?,?,?,?,?) ON CONFLICT DO NOTHING');
  function result(created,same,kind){
   if(created)return {status:kind+'_RECORDED',passIssued:false};
   if(same)return {status:kind+'_ALREADY_RECORDED',passIssued:false};
   return {status:'BLOCKED',reason:kind+'_CONFLICT_REQUIRES_RECONCILIATION',passIssued:false};
  }
  function hasContract(applicationId,dogId){
   const row=contract.get(applicationId);
   return row?.dog_id===dogId&&
    createHash('sha256').update(row.copy).digest('hex')===row.copy_sha256;
  }
  return Object.freeze({
   kind:'LOCAL_MANUAL_OPENING_REVIEW',
   close:()=>db.close(),
   hasContract,
   publishDiary({bookingId,customerId,staffId,report,publishedAt}){
    const body=JSON.stringify(report);
    if(publish.run(bookingId,customerId,staffId,body,publishedAt).changes===1)return 'PUBLISHED';
    return diary.get(bookingId,customerId)?.report===body?'ALREADY_PUBLISHED':'REVIEW_REQUIRED';
   },
   getDiary(bookingId,customerId){
    const row=diary.get(bookingId,customerId);
    return row?{...JSON.parse(row.report),publishedAt:row.published_at}:null;
   },
   saveContract({applicationId,dogId,actor,copyRef,copySha256,bytes,version,reviewedAt,checks}){
    const saved=insertContract.run(applicationId,dogId,actor,copyRef,copySha256,bytes,version,reviewedAt,JSON.stringify(checks));
    const row=contract.get(applicationId);
    return result(saved.changes===1,row?.copy_ref===copyRef&&row.copy_sha256===copySha256&&
     row.version===version&&hasContract(applicationId,dogId),'CONTRACT_REVIEW');
   },
   savePayment({applicationId,dogId,actor,method,reference,amount,pricing,reviewedAt,independentSource}){
    if(!hasContract(applicationId,dogId))
     return {status:'BLOCKED',reason:'MANUAL_CONTRACT_CONFIRMATION_REQUIRED',passIssued:false};
    const snapshot=JSON.stringify(pricing);
    const saved=insertPayment.run(applicationId,actor,method,reference,amount,snapshot,reviewedAt,independentSource);
    const row=payment.get(applicationId);
    return result(saved.changes===1,row?.method===method&&row.receipt_ref===reference&&
     row.amount===amount&&row.pricing===snapshot,'PAYMENT_REVIEW');
   }
  });
 }catch(error){db.close();throw error;}
}

module.exports={openManualOpeningLedger};
