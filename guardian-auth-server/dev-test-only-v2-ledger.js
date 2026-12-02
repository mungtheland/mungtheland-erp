'use strict';
// Local Windows TEST ONLY V2 store, never mounted in production.
// No raw bearer or submission IDs are persisted. Hashes are not anonymization.
const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const {PROJECT,INTAKE_FORM_ID}=require('./dev-tally-test-only-pair-readonly');
const {PAYMENT_FORM_ID}=require('./dev-test-only-v2-source');
const TTL_MS=30*60*1000;
const DIR='Mungtheland-TestOnly-V2-Link-Ledger';
const FILE='v2-link.sqlite';
const hash=x=>typeof x==='string'&&x.length===64&&!/[^0-9a-f]/.test(x);
const SCHEMA="CREATE TABLE link (slot INTEGER PRIMARY KEY CHECK(slot=1), token_key TEXT NOT NULL UNIQUE, intake_key TEXT NOT NULL UNIQUE, schema_key TEXT NOT NULL, issued_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, payment_key TEXT UNIQUE, CHECK(length(token_key)=64), CHECK(length(intake_key)=64), CHECK(length(schema_key)=64), CHECK(payment_key IS NULL OR length(payment_key)=64), CHECK(expires_at-issued_at=1800000)) STRICT";
function digest(kind,value){
 return createHash('sha256').update(JSON.stringify(['MD_TEST_ONLY_V2',PROJECT,INTAKE_FORM_ID,PAYMENT_FORM_ID,kind,value]),'utf8').digest('hex');
}
function validRecord(x){
 return x&&hash(x.tokenKey)&&hash(x.intakeKey)&&hash(x.schemaKey)&&
  Number.isSafeInteger(x.issuedAt)&&x.issuedAt>=0&&Number.isSafeInteger(x.expiresAt)&&
  x.expiresAt-x.issuedAt===TTL_MS;
}
// SQL core is independently tested; only openV2LocalLedger can bind live storage.
function createLedgerCore(db,{initialize=false,guard=()=>{}}={}){
 function tx(fn){
  guard();db.exec('BEGIN IMMEDIATE');
  try{const r=fn();db.exec('COMMIT');return r;}
  catch(e){try{db.exec('ROLLBACK');}catch(_){}throw e;}
 }
 guard();db.exec('PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL');
 if(initialize){db.exec('PRAGMA journal_mode=DELETE');tx(()=>{db.exec(SCHEMA);db.exec('PRAGMA user_version=2');});}
 const version=db.prepare('PRAGMA user_version').get();
 const schema=db.prepare("SELECT sql FROM sqlite_schema WHERE type='table' AND name='link'").get();
 const objects=db.prepare("SELECT type,name FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%'").all();
 const check=db.prepare('PRAGMA quick_check').all();
 if(version.user_version!==2||schema?.sql!==SCHEMA||objects.length!==1||
   check.length!==1||Object.values(check[0])[0]!=='ok')throw Error('V2_LEDGER_SCHEMA_INVALID');
 const read=db.prepare('SELECT * FROM link WHERE slot=1');
 const insert=db.prepare('INSERT INTO link(slot,token_key,intake_key,schema_key,issued_at,expires_at) VALUES(1,?,?,?,?,?)');
 const update=db.prepare('UPDATE link SET payment_key=? WHERE slot=1 AND payment_key IS NULL');
 return Object.freeze({
  inspect(){guard();const row=read.get();return Object.freeze({reserved:!!row,consumed:!!row&&row.payment_key!==null});},
  reserve(x){
   if(!validRecord(x))throw Error('V2_RECORD_INVALID');
   return tx(()=>{
    if(read.get())return 'ALREADY_RESERVED';
    if(insert.run(x.tokenKey,x.intakeKey,x.schemaKey,x.issuedAt,x.expiresAt).changes!==1)throw Error('V2_INSERT_UNCONFIRMED');
    return 'RESERVED';
   });
  },
  consume({tokenKey,intakeKey,schemaKey,paymentKey,submittedAt,now,clock}={}){
   if(![tokenKey,intakeKey,schemaKey,paymentKey].every(hash)||
      !Number.isSafeInteger(submittedAt)||!Number.isSafeInteger(now)||
      (clock!==undefined&&typeof clock!=='function'))throw Error('V2_CONSUME_INVALID');
   return tx(()=>{
    const row=read.get();
    if(!row||row.token_key!==tokenKey)return 'TOKEN_NOT_ISSUED';
    if(row.intake_key!==intakeKey||row.schema_key!==schemaKey)return 'TOKEN_BINDING_MISMATCH';
    if(!validRecord({tokenKey:row.token_key,intakeKey:row.intake_key,schemaKey:row.schema_key,issuedAt:row.issued_at,expiresAt:row.expires_at}))return 'TOKEN_RECORD_INVALID';
    if(row.payment_key!==null)return 'TOKEN_REPLAY_BLOCKED';
    const checkedAt=clock===undefined?now:clock();
    if(!Number.isSafeInteger(checkedAt)||checkedAt<now||checkedAt<row.issued_at||submittedAt<row.issued_at||submittedAt>checkedAt)return 'PAYMENT_TIME_INVALID';
    if(checkedAt>=row.expires_at||submittedAt>=row.expires_at)return 'TOKEN_EXPIRED';
    if(update.run(paymentKey).changes!==1)throw Error('V2_CONSUME_UNCONFIRMED');
    return 'CONSUMED';
   });
  }
 });
}
function windowsAcl(directory,file){
 const quote=x=>"'"+x.replace(/'/g,"''")+"'";
 const script=[
  "$ErrorActionPreference='Stop'",
  "$me=[System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value",
  "$allowed=@($me,'S-1-5-18','S-1-5-32-544')",
  "$d="+quote(directory),
  "$f="+quote(file),
  "$paths=@($d);if(Test-Path -LiteralPath $f){$paths+= $f}",
  "foreach($suffix in @('-journal','-wal','-shm')){if(Test-Path -LiteralPath ($f+$suffix)){$paths+=($f+$suffix)}}",
  "foreach($p in $paths){",
  " $item=Get-Item -LiteralPath $p -Force",
  " if(($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0){throw 'REPARSE'}",
  " $acl=Get-Acl -LiteralPath $p",
  " if($acl.GetOwner([System.Security.Principal.SecurityIdentifier]).Value -ne $me){throw 'OWNER'}",
  " if($p -eq $d -and -not $acl.AreAccessRulesProtected){throw 'INHERITANCE'}",
  " $ok=$false",
  " foreach($ace in $acl.GetAccessRules($true,$true,[System.Security.Principal.SecurityIdentifier])){",
  "  if($allowed -notcontains $ace.IdentityReference.Value -or $ace.AccessControlType -ne 'Allow'){throw 'ACE'}",
  "  if($ace.IdentityReference.Value -eq $me -and ($ace.FileSystemRights -band [System.Security.AccessControl.FileSystemRights]::FullControl) -eq [System.Security.AccessControl.FileSystemRights]::FullControl){",
  "   if($p -ne $d -or (($ace.InheritanceFlags -band 3) -eq 3 -and $ace.PropagationFlags -eq 'None')){$ok=$true}",
  "  }",
  " }",
  " if(-not $ok){throw 'RIGHTS'}",
  "}",
  "'PASS'"
 ].join("\n");
 try{return execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-EncodedCommand',
  Buffer.from(script,'utf16le').toString('base64')],{encoding:'utf8',windowsHide:true,timeout:10000,maxBuffer:8192,stdio:['ignore','pipe','ignore']}).trim()==='PASS';}
 catch(_){return false;}
}
function openV2LocalLedger({mode,projectId,initialize=false}={}){
 if(mode!=='DEV_TEST_ONLY_LOCAL'||projectId!==PROJECT||typeof initialize!=='boolean'||
  process.platform!=='win32')throw Error('V2_LOCAL_SCOPE_REQUIRED');
 const root=process.env.LOCALAPPDATA;
 if(typeof root!=='string'||!/^[A-Za-z]:\\/.test(root))throw Error('V2_LOCAL_DIRECTORY_REQUIRED');
 const directory=path.join(root,DIR),file=path.join(directory,FILE);
 function guard(requireFile=true){
  const d=fs.lstatSync(directory);
  if(!d.isDirectory()||d.isSymbolicLink()||
   path.normalize(fs.realpathSync(directory)).toLowerCase()!==path.normalize(directory).toLowerCase())
   throw Error('V2_DIRECTORY_INVALID');
  for(const name of [file,file+'-journal',file+'-wal',file+'-shm']){
   if(name!==file&&!fs.existsSync(name))continue;
   if(name===file&&!requireFile&&!fs.existsSync(name))continue;
   const x=fs.lstatSync(name);
   if(!x.isFile()||x.isSymbolicLink()||x.nlink!==1)throw Error('V2_FILE_INVALID');
  }
  if(!windowsAcl(directory,file))throw Error('V2_ACL_UNVERIFIED');
 }
 guard(!initialize);
 if(initialize){
  // Requires explicit operator-created empty directory. Never recreate after a loss.
  if(fs.readdirSync(directory).length!==0)throw Error('V2_DIRECTORY_NOT_EMPTY');
  const marker=fs.openSync(path.join(directory,'initialized-once'),'wx',0o600);
  try{fs.fsyncSync(marker);}finally{fs.closeSync(marker);}
  const fd=fs.openSync(file,'wx',0o600);fs.closeSync(fd);
 }else{
  const marker=fs.lstatSync(path.join(directory,'initialized-once'));
  if(!marker.isFile()||marker.isSymbolicLink()||marker.nlink!==1)throw Error('V2_INIT_MARKER_INVALID');
 }
 guard();
 const {DatabaseSync}=require('node:sqlite');
 const db=new DatabaseSync(file);
 try{
  const core=createLedgerCore(db,{initialize,guard});
  let closed=false;
  return Object.freeze({...core,close(){if(!closed){db.close();closed=true;}}});
 }catch(e){db.close();throw e;}
}
module.exports={TTL_MS,DIR,FILE,digest,createLedgerCore,openV2LocalLedger};
