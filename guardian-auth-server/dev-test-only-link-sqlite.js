'use strict';
// SYNTHETIC ONLY. Local temporary SQLite database, never a real token store.
// No network, no production paths, no live credentials, no schema migration.
// Raw bearer tokens and raw submission IDs are not persisted.
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {INTAKE_FORM_ID,PAYMENT_FORM_ID}=require('./dev-tally-test-only-pair-readonly');
const {TTL_MS}=require('./dev-test-only-link-security');
const PREFIX='mungtheland-link-ledger-';
const FILE='synthetic-link.sqlite';
const HASH=/^[0-9a-f]{64}$/;
const hashValid=x=>typeof x==='string'&&x.length===64&&HASH.test(x);
const SCHEMA="CREATE TABLE links (token_key TEXT PRIMARY KEY NOT NULL, intake_key TEXT NOT NULL UNIQUE, intake_form_id TEXT NOT NULL, payment_form_id TEXT NOT NULL, issued_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, payment_key TEXT UNIQUE, CHECK(length(token_key)=64), CHECK(length(intake_key)=64), CHECK(payment_key IS NULL OR length(payment_key)=64), CHECK(expires_at>issued_at)) STRICT";
function createSyntheticSqliteLedger({mode,directory,createNew=false}={}){
 if(mode!=='SYNTHETIC_ONLY'||typeof directory!=='string'||!path.isAbsolute(directory)||
  typeof createNew!=='boolean')throw Error('SYNTHETIC_SQLITE_SCOPE_REQUIRED');
 const root=fs.realpathSync(os.tmpdir());
 const real=fs.realpathSync(directory);
 const stat=fs.lstatSync(directory);
 if(!stat.isDirectory()||stat.isSymbolicLink()||path.relative(root,path.dirname(real))!==''||
  !path.basename(real).startsWith(PREFIX)||real===root||
  (process.platform!=='win32'&&(stat.mode&0o077)!==0))
  throw Error('SYNTHETIC_SQLITE_DIRECTORY_REQUIRED');
 const file=path.join(real,FILE);
 // Explicit initialization only; never recreate a missing ledger on reopen.
 if(createNew){const fd=fs.openSync(file,'wx',0o600);fs.closeSync(fd);}
 const info=fs.lstatSync(file);
 if(!info.isFile()||info.isSymbolicLink()||info.nlink!==1||
  (process.platform!=='win32'&&(info.mode&0o077)!==0))throw Error('SYNTHETIC_SQLITE_FILE_INVALID');
 const {DatabaseSync}=require('node:sqlite');
 const db=new DatabaseSync(file);
 let closed=false;
 function transaction(fn){
  db.exec('BEGIN IMMEDIATE');
  try{const result=fn();db.exec('COMMIT');return result;}
  catch(e){try{db.exec('ROLLBACK');}catch(_){}throw e;}
 }
 try{
  db.exec('PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL');
  if(createNew){
   db.exec('PRAGMA journal_mode=DELETE');
   transaction(()=>{db.exec(SCHEMA);db.exec('PRAGMA user_version=1');});
  }
  const version=db.prepare('PRAGMA user_version').get();
  const schema=db.prepare("SELECT sql FROM sqlite_schema WHERE type='table' AND name='links'").get();
  const objects=db.prepare("SELECT type,name FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%'").all();
  const check=db.prepare('PRAGMA quick_check').all();
  if(version.user_version!==1||schema?.sql!==SCHEMA||objects.length!==1||
   check.length!==1||Object.values(check[0])[0]!=='ok')
   throw Error('SYNTHETIC_SQLITE_SCHEMA_INVALID');
 }catch(e){db.close();throw e;}
 const byToken=db.prepare('SELECT * FROM links WHERE token_key=?');
 const byIntake=db.prepare('SELECT 1 AS found FROM links WHERE intake_key=?');
 const byPayment=db.prepare('SELECT 1 AS found FROM links WHERE payment_key=?');
 const insert=db.prepare('INSERT INTO links(token_key,intake_key,intake_form_id,payment_form_id,issued_at,expires_at) VALUES(?,?,?,?,?,?)');
 const consume=db.prepare('UPDATE links SET payment_key=? WHERE token_key=? AND payment_key IS NULL');
 return Object.freeze({
  reserve(key,record){
   if(!hashValid(key)||!hashValid(record?.intakeKey)||record.intakeFormId!==INTAKE_FORM_ID||
    record.paymentFormId!==PAYMENT_FORM_ID||!Number.isSafeInteger(record.issuedAt)||
    record.issuedAt<0||!Number.isSafeInteger(record.expiresAt)||
    record.expiresAt!==record.issuedAt+TTL_MS)throw Error('SYNTHETIC_SQLITE_RECORD_INVALID');
   return transaction(()=>{
    if(byIntake.get(record.intakeKey))return 'INTAKE_ALREADY_RESERVED';
    if(byToken.get(key))return 'TOKEN_COLLISION';
    if(insert.run(key,record.intakeKey,record.intakeFormId,record.paymentFormId,
      record.issuedAt,record.expiresAt).changes!==1)throw Error('INSERT_UNCONFIRMED');
    return 'RESERVED';
   });
  },
  consume(key,paymentKey,validate){
   if(!hashValid(key)||!hashValid(paymentKey)||typeof validate!=='function')
    throw Error('SYNTHETIC_SQLITE_CONSUME_INVALID');
   return transaction(()=>{
    const row=byToken.get(key);
    const record=row?Object.freeze({intakeKey:row.intake_key,intakeFormId:row.intake_form_id,
     paymentFormId:row.payment_form_id,issuedAt:row.issued_at,expiresAt:row.expires_at,
     used:row.payment_key!==null}):undefined;
    const reason=validate(record);
    if(reason!==null){
     if(typeof reason!=='string'||!reason)throw Error('VALIDATION_RESULT_INVALID');
     return reason;
    }
    if(!row)return 'TOKEN_NOT_ISSUED';
    if(row.payment_key!==null)return 'TOKEN_REPLAY_BLOCKED';
    if(byPayment.get(paymentKey))return 'PAYMENT_REPLAY_BLOCKED';
    if(consume.run(paymentKey,key).changes!==1)throw Error('CONSUME_UNCONFIRMED');
    return 'CONSUMED';
   });
  },
  close(){if(!closed){db.close();closed=true;}}
 });
}
module.exports={createSyntheticSqliteLedger,PREFIX,FILE};
