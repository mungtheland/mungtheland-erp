'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {SHEET_ID,FIELDS}=require('./dev-intake-contract-source-readiness');
const {MAX_BYTES,safeUrl,createDevSignatureByteReadiness}=
 require('./dev-tally-signature-byte-readiness');
const ID='o9JOLlM',TOKEN_URL='https://storage.tally.so/test-signature.png?secret=DO_NOT_PRINT';
const png=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),Buffer.from('SYNTHETIC PNG TEST BYTES')]);
function response({status=200,mime='image/png',length=null,redirected=false,body=png,throwRead=false}={}){
 return {status,redirected,
  headers:{get:k=>k==='content-type'?mime:k==='content-length'?length:null},
  body:{getReader(){let yielded=false;return {
   async read(){if(throwRead)throw Error('PRIVATE_TOKEN');
    if(yielded)return {done:true};yielded=true;
    return {done:false,value:body};
   },
   async cancel(){}
  }}}};
}
function fixture({ids=[['Submission ID'],[ID]],links=[[FIELDS[51]],[TOKEN_URL]],
 fetchResult=response(),failSheet=false,failFetch=false}={}){
 const sheetCalls=[],httpCalls=[];
 const sheets={spreadsheets:{values:{get:async args=>{
  sheetCalls.push(args);
  if(failSheet)throw Error('PRIVATE_SHEET_ERROR');
  if(args.range.includes('A1:A1000'))return {data:{values:ids}};
  if(args.range.includes('AZ1:AZ1000'))return {data:{values:links}};
  throw Error('UNEXPECTED_RANGE');
 }}}};
 const inspect=createDevSignatureByteReadiness({sheets,fetchImpl:async(url,options)=>{
  httpCalls.push({url,options});
  if(failFetch)throw Error('PRIVATE_LINK_ERROR');
  return fetchResult;
 }});
 return {inspect, sheetCalls,httpCalls};
}
function neverApproved(x){
 assert.equal(x.status,'NEEDS_REVIEW');assert.equal(x.writes,0);
 assert.equal(x.readOnly,true);assert.equal(x.contractSignedVerified,false);
 assert.equal(x.signatureOriginalArchived,false);
 assert.equal(x.paymentEligible,false);assert.equal(x.passIssuable,false);
}
test('source signature bytes produce SHA-256 without trusted archive or signature approval',async()=>{
 const f=fixture(),x=await f.inspect.inspect(ID);
 neverApproved(x);
 assert.equal(x.reason,'DEV_SIGNATURE_DIGEST_MEASURED_ONLY');
 assert.equal(x.signatureBytesMeasured,true);assert.equal(x.byteLength,png.length);
 assert.equal(x.signatureSha256,createHash('sha256').update(png).digest('hex'));
 assert.deepEqual(f.sheetCalls,[
  {spreadsheetId:SHEET_ID,range:"'시트1'!A1:A1000"},
  {spreadsheetId:SHEET_ID,range:"'시트1'!AZ1:AZ1000"}
 ]);
 assert.equal(f.httpCalls.length,1);
 assert.equal(f.httpCalls[0].options.redirect,'manual');
 assert.equal(f.httpCalls[0].options.method,'GET');
 assert.equal(f.httpCalls[0].options.credentials,'omit');
 assert.equal(JSON.stringify(x).includes('DO_NOT_PRINT'),false);
});
test('strict URL allowlist rejects SSRF, redirects, credentials and non-images',()=>{
 for(const url of [
  'http://storage.tally.so/file.png','https://storage.tally.so.evil.test/a.png',
  'https://evil.test/file.png','https://localhost/file.png',
  'https://user:pass@storage.tally.so/image.png',
  'https://storage.tally.so:8443/signature.png',
  'https://storage.tally.so/other.pdf',
  'https://storage.tally.so/file.png#fragment',
  'file:///tmp/secret.png','',
  'https://127.0.0.1/a.png'
 ])assert.equal(safeUrl(url),null);
 assert.ok(safeUrl(TOKEN_URL));
});
test('missing, duplicated or invalid rows never fetch signature',async()=>{
 for(const [ids,links,reason] of [
  [[['Submission ID']],[[FIELDS[51]]],'DEV_SIGNATURE_INTAKE_ROW_ABSENT'],
  [[['Submission ID'],[ID],[ID]],[[FIELDS[51]],[TOKEN_URL],[TOKEN_URL]],'DEV_SIGNATURE_INTAKE_ROW_DUPLICATE'],
  [[['Not Submission ID'],[ID]],[[FIELDS[51]],[TOKEN_URL]],'DEV_SIGNATURE_SOURCE_SCHEMA_INVALID'],
  [[['Submission ID'],[ID]],[['wrong header'],[TOKEN_URL]],'DEV_SIGNATURE_SOURCE_SCHEMA_INVALID'],
  [[['Submission ID'],[ID]],[[FIELDS[51]],['https://evil.test/bad.png']],'DEV_SIGNATURE_REFERENCE_NOT_ALLOWLISTED']
 ]){
  const f=fixture({ids,links}),x=await f.inspect.inspect(ID);
  neverApproved(x);assert.equal(x.reason,reason);assert.equal(f.httpCalls.length,0);
 }
});
test('never follow redirects or accept non-image types',async()=>{
 for(const [res,reason] of [
  [response({status:302}), 'DEV_SIGNATURE_FETCH_UNAVAILABLE'],
  [response({redirected:true}), 'DEV_SIGNATURE_FETCH_UNAVAILABLE'],
  [response({mime:'text/html'}), 'DEV_SIGNATURE_CONTENT_TYPE_REJECTED']
 ]){
  const x=await fixture({fetchResult:res}).inspect.inspect(ID);
  neverApproved(x);assert.equal(x.reason,reason);
 }
});
test('reject declared or streamed oversized images',async()=>{
 for(const res of [
  response({length:String(MAX_BYTES+1)}),
  response({body:Buffer.alloc(MAX_BYTES+1)})
 ]){
  const x=await fixture({fetchResult:res}).inspect.inspect(ID);
  neverApproved(x);assert.equal(x.reason,'DEV_SIGNATURE_OVERSIZED');
 }
});
test('fake PNG magic or corrupted image never produce a digest',async()=>{
 const x=await fixture({fetchResult:response({body:Buffer.from('not a PNG file 1234')})}).inspect.inspect(ID);
 neverApproved(x);assert.equal(x.reason,'DEV_SIGNATURE_FILE_MAGIC_INVALID');
 assert.equal(x.signatureBytesMeasured,false);
});
test('empty or malformed intake ID never reads Sheets',async()=>{
 const f=fixture();
 for(const id of ['',null,'../../secret','x'.repeat(161)]){
  const x=await f.inspect.inspect(id);
  neverApproved(x);assert.equal(x.reason,'DEV_SIGNATURE_INTAKE_ID_INVALID');
 }
 assert.equal(f.sheetCalls.length,0);
});
test('source, file, and streaming failures are generic and never leak URL',async()=>{
 for(const opts of [
  {failSheet:true},{failFetch:true},{fetchResult:response({throwRead:true})}
 ]){
  const x=await fixture(opts).inspect.inspect(ID);
  neverApproved(x);
  assert.equal(x.signatureBytesMeasured,false);
  assert.equal(JSON.stringify(x).includes('PRIVATE_'),false);
  assert.equal(JSON.stringify(x).includes('DO_NOT_PRINT'),false);
 }
});
test('production project and missing read ports are rejected',()=>{
 const fake={spreadsheets:{values:{get:async()=>({})}}};
 assert.throws(()=>createDevSignatureByteReadiness({
  sheets:fake,projectId:'production',fetchImpl:()=>{}
 }),/DEV_SIGNATURE_BYTES_READER_NOT_CONFIGURED/);
 assert.throws(()=>createDevSignatureByteReadiness({}),/DEV_SIGNATURE_BYTES_READER_NOT_CONFIGURED/);
});
