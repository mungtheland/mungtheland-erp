'use strict';
// DEV-only, no-write Tally signature-object byte measurement.
// Do not call this a legal signature verification or independent trusted archive.
const {createHash}=require('node:crypto');
const {SHEET_ID,FIELDS}=require('./dev-intake-contract-source-readiness');
const PROJECT='mungtheland-guardian-test';
const COL_IDS="'시트1'!A1:A1000";
const COL_SIGNATURE="'시트1'!AZ1:AZ1000";
const MAX_BYTES=2*1024*1024;
const ID=/^[A-Za-z0-9._:-]{1,160}$/;
const result=(reason,detail={})=>Object.freeze({
 status:'NEEDS_REVIEW',reason,environment:'DEV',readOnly:true,writes:0,
 signatureBytesMeasured:false,signatureOriginalArchived:false,
 contractSignedVerified:false,erpApproved:false,
 paymentEligible:false,passIssuable:false,...detail
});
function safeUrl(raw){
 if(typeof raw!=='string'||raw.length>4096)return null;
 let url;
 try{url=new URL(raw);}catch(_){return null;}
 if(url.protocol!=='https:'||url.hostname!=='storage.tally.so'||
    url.username||url.password||url.port||url.hash||
    !/^\/[^?#]+\.(?:png|jpe?g|webp)$/i.test(url.pathname))
  return null;
 return url;
}
function verifyMagic(buffer,contentType){
 if(!Buffer.isBuffer(buffer)||buffer.length<12)return false;
 if(contentType==='image/png')
  return buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
 if(contentType==='image/jpeg')
  return buffer[0]===255&&buffer[1]===216&&buffer[2]===255;
 if(contentType==='image/webp')
  return buffer.subarray(0,4).toString('ascii')==='RIFF'&&
    buffer.subarray(8,12).toString('ascii')==='WEBP';
 return false;
}
function createDevSignatureByteReadiness({sheets,fetchImpl=globalThis.fetch,
 projectId=PROJECT}={}){
 if(projectId!==PROJECT||typeof sheets?.spreadsheets?.values?.get!=='function'||
  typeof fetchImpl!=='function')throw Error('DEV_SIGNATURE_BYTES_READER_NOT_CONFIGURED');
 return Object.freeze({async inspect(intakeSubmissionId){
  if(typeof intakeSubmissionId!=='string'||!ID.test(intakeSubmissionId))
   return result('DEV_SIGNATURE_INTAKE_ID_INVALID');
  let a,b;
  try{
   [a,b]=await Promise.all([
    sheets.spreadsheets.values.get({spreadsheetId:SHEET_ID,range:COL_IDS}),
    sheets.spreadsheets.values.get({spreadsheetId:SHEET_ID,range:COL_SIGNATURE})
   ]);
  }catch(_){return result('DEV_SIGNATURE_SOURCE_READ_UNAVAILABLE');}
  const ids=a?.data?.values,refs=b?.data?.values;
  if(!Array.isArray(ids)||!Array.isArray(refs)||ids.length<1||
   ids.length>1000||refs.length<1||refs.length>1000||
   ids[0]?.[0]!=='Submission ID'||refs[0]?.[0]!==FIELDS[51])
   return result('DEV_SIGNATURE_SOURCE_SCHEMA_INVALID');
  const indices=[];
  for(let i=1;i<ids.length;i++)if(ids[i]?.[0]===intakeSubmissionId)indices.push(i);
  if(indices.length===0)return result('DEV_SIGNATURE_INTAKE_ROW_ABSENT');
  if(indices.length!==1)return result('DEV_SIGNATURE_INTAKE_ROW_DUPLICATE');
  const url=safeUrl(refs[indices[0]]?.[0]);
  if(!url)return result('DEV_SIGNATURE_REFERENCE_NOT_ALLOWLISTED');
  let response;
  try{
   response=await fetchImpl(url.href,{
    method:'GET',redirect:'manual',credentials:'omit',cache:'no-store',
    signal:AbortSignal.timeout(10000),
    headers:{Accept:'image/png,image/jpeg,image/webp'}
   });
  }catch(_){return result('DEV_SIGNATURE_FETCH_UNAVAILABLE');}
  if(!response||response.status!==200||response.redirected===true||
   typeof response.headers?.get!=='function'||
   !response.body||typeof response.body.getReader!=='function')
   return result('DEV_SIGNATURE_FETCH_UNAVAILABLE');
  const mime=(response.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
  if(!['image/png','image/jpeg','image/webp'].includes(mime))
   return result('DEV_SIGNATURE_CONTENT_TYPE_REJECTED');
  const sizeHeader=response.headers.get('content-length');
  if(sizeHeader!=null&&(!/^\d+$/.test(sizeHeader)||Number(sizeHeader)>MAX_BYTES))
   return result('DEV_SIGNATURE_OVERSIZED');
  const reader=response.body.getReader(),parts=[];
  let bytes=0;
  try{
   for(;;){
    const next=await reader.read();
    if(next.done)break;
    if(!(next.value instanceof Uint8Array))throw Error('INVALID_CHUNK');
    bytes+=next.value.byteLength;
    if(bytes>MAX_BYTES){await reader.cancel();return result('DEV_SIGNATURE_OVERSIZED');}
    parts.push(Buffer.from(next.value));
   }
  }catch(_){return result('DEV_SIGNATURE_FETCH_UNAVAILABLE');}
  const signature=Buffer.concat(parts,bytes);
  if(!verifyMagic(signature,mime))return result('DEV_SIGNATURE_FILE_MAGIC_INVALID');
  // Digest measurement makes accidental changes detectable when compared to a
  // later, independently pinned archive record. This step does NOT pin or store it.
  return result('DEV_SIGNATURE_DIGEST_MEASURED_ONLY',{
   signatureBytesMeasured:true,byteLength:bytes,
   signatureSha256:createHash('sha256').update(signature).digest('hex')
  });
 }});
}
module.exports={PROJECT,MAX_BYTES,safeUrl,createDevSignatureByteReadiness};
