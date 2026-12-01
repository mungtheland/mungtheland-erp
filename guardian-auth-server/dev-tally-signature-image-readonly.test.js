'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {FORM_ID,MAX_IMAGE_BYTES,secureTallyFileUrl,imageMime,
 extractTestSignatureLinks,inspectTestSignatureLinks,parseSignatureAnswer,
 checkDevSignatureImageBytes:check}=
 require('./dev-tally-signature-image-readonly');
const {PINS}=require('./dev-tally-current-question-pins');
const KEY='SYNTHETIC_KEY_NOT_REAL_API_SECRET';
const image=Buffer.from([137,80,78,71,13,10,26,10,0,0,0,0,1]);
const url=i=>'https://storage.tally.so/private/synthetic-'+i+
 '.png?id=SYN'+i+'&accessToken=NOT_REAL_'+i+'&signature=FAKE_'+i;
const page=()=>({page:1,hasMore:false,
 submissions:Array.from({length:12},(_,i)=>{
  const id='SYNTHETIC_SUBMISSION_'+i;
  return {id,formId:FORM_ID,isCompleted:true,
   submittedAt:'2026-11-29T04:15:00.000Z',
   previewUrl:'PRIVATE_PREVIEW_AND_RESPONDENT',
   responses:[{questionId:PINS.signature.questionId,
    id:'SYNTHETIC_RESPONSE_'+i,formId:FORM_ID,submissionId:id,
    answer:url(i),formattedAnswer:'PRIVATE_PERSON_DATA'},
    {questionId:PINS.contract.questionId,
     answer:'PRIVATE_OTHER_CONSENT_ANSWER'}
   ]};
 })});
function safe(r){
 assert.equal(r.status,'NEEDS_REVIEW');
 assert.equal(r.sourceFormId,'OQGrdk');
 assert.equal(r.readOnly,true);
 assert.equal(r.writes,0);
 assert.equal(r.initialNewSpendBudgetKrw,0);
 for(const prop of ['originalImmutableArchiveVerified',
  'submissionTimeTermsVerified','webhookHmacVerified',
  'sourceRecordImmutable','contractSignedVerified','erpApproved',
  'paymentEligible','passIssuable','deploymentAllowed'])
  assert.equal(r[prop],false);
 const data=JSON.stringify(r);
 for(const v of [KEY,'accessToken','SYNTHETIC_SUBMISSION_',
  'PRIVATE_PERSON_DATA','PRIVATE_PREVIEW','NOT_REAL_','storage.tally.so'])
  assert.equal(data.includes(v),false);
}
function clients(p=page(),{imageBody=image,statusCode=200}={}){
 const api=[],images=[];
 return {api,images,
  getApi:async request=>{
   api.push(request);
   return {statusCode:200,body:JSON.stringify(p)};
  },
  getImage:async request=>{
   images.push(request);
   return {statusCode,body:imageBody};
  }};
}
test('12 valid test signature image bytes pass only read-only inspection',async()=>{
 const c=clients();
 const r=await check({...c,apiKey:KEY});safe(r);
 assert.equal(r.reason,'DEV_SIGNATURE_IMAGE_BYTES_OBSERVED_ONLY');
 assert.equal(r.signatureFileBytesReadable,true);
 assert.equal(r.signatureImageMagicVerified,true);
 assert.equal(r.inspectedImageCount,12);
 assert.equal(r.distinctImageHashCount,1);
 assert.equal(r.observedMimeCounts.png,12);
 assert.equal(r.filesWritten,0);
 assert.equal(c.api.length,1);assert.equal(c.images.length,12);
 assert.equal(c.api[0].method,'GET');
 assert.equal(c.api[0].hostname,'api.tally.so');
 assert.equal(c.images.every(x=>x.method==='GET'&&
  x.expectedHost==='storage.tally.so'),true);
});
test('distinct original images have distinct only-in-memory digests',async()=>{
 const c=clients();
 c.getImage=async request=>{
  const i=Number(new URL(request.url).searchParams.get('id').slice(3));
  return {statusCode:200,body:Buffer.concat([image,Buffer.from([i])])};
 };
 const r=await check({...c,apiKey:KEY});safe(r);
 assert.equal(r.distinctImageHashCount,12);
});
test('all untrusted hosts and redirects are blocked',()=>{
 for(const urlText of [
  'http://storage.tally.so/private/a.png?id=a&accessToken=b&signature=c',
  'https://evil.com/private/a.png?id=a&accessToken=b&signature=c',
  'https://storage.tally.so.evil.com/private/a.png?id=a&accessToken=b&signature=c',
  'https://user@storage.tally.so/private/a.png?id=a&accessToken=b&signature=c',
  'https://storage.tally.so/public/a.png?id=a&accessToken=b&signature=c',
  'https://storage.tally.so/private/a.png?id=a&accessToken=b&signature=c#fragment',
  'https://storage.tally.so/private/a.png?id=a&accessToken=b&signature=c&id=d'
 ])assert.equal(secureTallyFileUrl(urlText),false);
 assert.equal(secureTallyFileUrl(url(1)),true);
});
test('malformed signature links are rejected before image GET',async()=>{
 for(const v of ['',null,'not-url',
  'https://storage.tally.so/private/test.png?id=1&accessToken=x']){
  const p=page();p.submissions[0].responses[0].answer=v;
  let calls=0;
  const r=await check({apiKey:KEY,
   getApi:async()=>({statusCode:200,body:JSON.stringify(p)}),
   getImage:async()=>{calls++;throw Error('must not fetch')}});
  safe(r);
  assert.equal(r.reason,'DEV_SIGNATURE_RESPONSE_LINKS_REQUIRE_REVIEW');
  assert.equal(calls,0);
 }
});
test('duplicate or non-dev submissions and wrong date prevent any download',async()=>{
 for(const change of [
  p=>{p.submissions[0].formId='PRzER1'},
  p=>{p.submissions[0].id=p.submissions[1].id},
  p=>{p.submissions[0].submittedAt='2026-12-07T08:00:00Z'},
  p=>{p.submissions[0].isCompleted=false},
  p=>{p.hasMore=true},
  p=>{p.submissions.pop()},
  p=>{p.submissions[0].responses.push(p.submissions[0].responses[0])}
 ]){
  const p=page();change(p);
  let count=0;
  const r=await check({apiKey:KEY,
   getApi:async()=>({statusCode:200,body:JSON.stringify(p)}),
   getImage:async()=>{count++;return {statusCode:200,body:image}}});
  safe(r);
  assert.equal(r.reason,'DEV_SIGNATURE_RESPONSE_LINKS_REQUIRE_REVIEW');
  assert.equal(count,0);
 }
});
test('unsupported image magic, oversized content and non-200 stop inspection',async()=>{
 for(const detail of [
  {imageBody:Buffer.from('not-an-image')},
  {imageBody:Buffer.alloc(MAX_IMAGE_BYTES+1)},
  {imageBody:Buffer.alloc(12)},
  {statusCode:302},
  {statusCode:403}
 ]){
  const r=await check({...clients(page(),detail),apiKey:KEY});
  safe(r);
  assert.equal(r.signatureFileBytesReadable,false);
  assert.ok(['DEV_SIGNATURE_IMAGE_MAGIC_OR_SIZE_INVALID',
   'DEV_SIGNATURE_IMAGE_HTTP_ERROR'].includes(r.reason));
  assert.equal(r.checkedCount,0);
 }
});
test('PNG JPEG WebP magic signatures are recognized without image publication',()=>{
 assert.equal(imageMime(image),'image/png');
 assert.equal(imageMime(Buffer.from([255,216,255,0,0,0,0,0,0,0,0,0])),
  'image/jpeg');
 assert.equal(imageMime(Buffer.from('RIFF0000WEBP','ascii')),'image/webp');
 assert.equal(imageMime(Buffer.from('RIFF0000WEBP','ascii').subarray(0,10)),null);
});
test('invalid credentials, malformed API and HTTP errors never touch images',async()=>{
 for(const auth of [null,'short','BAD\r\nHEADER']){
  const r=await check({apiKey:auth,
   getApi:async()=>{throw Error('NO')},
   getImage:async()=>{throw Error('NO')}});
  safe(r);
  assert.equal(r.reason,'DEV_SIGNATURE_IMAGE_READERS_NOT_CONFIGURED');
 }
 for(const response of [
  {statusCode:403,body:'PRIVATE_BODY'},
  {statusCode:404,body:'PRIVATE_BODY'},
  {statusCode:200,body:'invalid-json'},
  {statusCode:200,body:''}
 ]){
  const r=await check({apiKey:KEY,
   getApi:async()=>response,
   getImage:async()=>{throw Error('NO')}});
  safe(r);
  assert.ok(['DEV_SIGNATURE_API_GET_NON_SUCCESS',
   'DEV_SIGNATURE_RESPONSE_SCHEMA_INVALID'].includes(r.reason));
 }
});
test('failure during file fetch neither prints signed URL nor continues',async()=>{
 let count=0;
 const r=await check({apiKey:KEY,
  getApi:async()=>({statusCode:200,body:JSON.stringify(page())}),
  getImage:async()=>{count++;throw Error(KEY+' PRIVATE_URL '+url(0))}});
 safe(r);
 assert.equal(r.reason,'DEV_SIGNATURE_IMAGE_READ_FAILED');
 assert.equal(r.checkedCount,0);assert.equal(count,1);
});
test('signature-link extraction output stays entirely internal',()=>{
 const p=page(),extracted=extractTestSignatureLinks(p);
 assert.equal(extracted.length,12);
 assert.equal(extracted.every(x=>secureTallyFileUrl(x)),true);
 assert.equal(imageMime(Buffer.from('not a file')),null);
 assert.equal(typeof createHash,'function');
});


test('Tally SIGNATURE-style file object array is normalized without leaking response',async()=>{
 const p=page();
 p.submissions.forEach((s,i)=>{
  const file={id:'PRIVATE_ID_'+i,name:'PRIVATE_SIGNATURE_'+i+'.png',
   url:url(i),mimeType:'image/png',size:7646};
  s.responses[0].answer=[file];
 });
 const c=clients(p);
 const r=await check({...c,apiKey:KEY});
 safe(r);
 assert.equal(r.reason,'DEV_SIGNATURE_IMAGE_BYTES_OBSERVED_ONLY');
 assert.equal(r.inspectedImageCount,12);
 assert.equal(c.images.length,12);
});

test('JSON-encoded Tally signature array with url and metadata is supported',async()=>{
 const p=page();
 p.submissions.forEach((s,i)=>{
  s.responses[0].answer=JSON.stringify([{
   id:'PRIVATE_FILE_ID_'+i,
   url:url(i),
   mimeType:'image/png',
   name:'PRIVATE_FILE_NAME',
   size:256
  }]);
 });
 const diagnostic=inspectTestSignatureLinks(p);
 assert.equal(diagnostic.links.length,12);
 assert.equal(diagnostic.summary.answerShapes.JSON_ARRAYOBJECT,12);
 const r=await check({...clients(p),apiKey:KEY});
 safe(r);assert.equal(r.inspectedImageCount,12);
 assert.equal(JSON.stringify(r).includes('PRIVATE_FILE_NAME'),false);
});

test('a JSON object with one signature URL is accepted, no raw metadata emitted',async()=>{
 const p=page();
 p.submissions.forEach((s,i)=>{
  s.responses[0].answer=JSON.stringify({
    url:url(i),name:'PRIVATE_SIGNER_NAME'
  });
 });
 const r=await check({...clients(p),apiKey:KEY});
 safe(r);assert.equal(r.inspectedImageCount,12);
});

test('unsafe file-list variants are rejected with safe classification',async()=>{
 for(const answer of [
  [],[{url:url(1)},{url:url(2)}],
  '[{"url": "https://example.com/other.png"}]',
  JSON.stringify([{url:'http://storage.tally.so/private/a.png?id=1&accessToken=2&signature=3'}]),
  '{"url": "missing-closing"',
  [{url:'https://storage.tally.so/other/a.png?id=1&accessToken=2&signature=3'}]
 ]){
  const p=page();p.submissions[0].responses[0].answer=answer;
  let download=0;
  const r=await check({getApi:async()=>({statusCode:200,body:JSON.stringify(p)}),
   getImage:async()=>{download++;throw Error('MUST_NOT_FETCH')},apiKey:KEY});
  safe(r);
  assert.equal(r.reason,'DEV_SIGNATURE_RESPONSE_LINKS_REQUIRE_REVIEW');
  assert.equal(r.failureClass,'SIGNATURE_ANSWER_LINK_FORMAT');
  assert.equal(download,0);
  assert.equal(Object.values(r.answerShapes).reduce((a,b)=>a+b,0),1);
  assert.equal(r.signatureResponsesFound,1);
 }
});

test('when only formattedAnswer is a valid link, fail closed and count without using it',async()=>{
 const p=page();
 p.submissions[0].responses[0].answer='PRIVATE_OTHER_STRING';
 p.submissions[0].responses[0].formattedAnswer=url(0);
 let count=0;
 const r=await check({getApi:async()=>({statusCode:200,body:JSON.stringify(p)}),
  getImage:async()=>{count++;throw Error('MUST_NOT_FETCH')},apiKey:KEY});
 safe(r);assert.equal(count,0);
 assert.equal(r.reason,'DEV_SIGNATURE_RESPONSE_LINKS_REQUIRE_REVIEW');
 assert.equal(r.formattedAnswerSafeUrlCount,1);
 assert.equal(r.failureClass,'SIGNATURE_ANSWER_LINK_FORMAT');
});

test('valid signature links remain unique across structured and direct answers',()=>{
 const p=page();
 p.submissions[0].responses[0].answer=[{url:url(0)}];
 p.submissions[1].responses[0].answer=JSON.stringify([{url:url(0)}]);
 const r=inspectTestSignatureLinks(p);
 assert.equal(r.links,null);
 assert.equal(r.summary.failureClass,'DUPLICATE_SIGNATURE_LINK');
 assert.equal(r.summary.acceptedReferences,1);
 assert.equal(JSON.stringify(r.summary).includes('accessToken'),false);
});


test('duplicate content metadata gives grouped counts but no IDs, hashes or URLs',async()=>{
 const c=clients();
 c.getImage=async request=>{
  const i=Number(new URL(request.url).searchParams.get('id').slice(3));
  // 12 image files -> 10 unique byte streams; two duplicated pairs.
  const byte=i===1?0:i===3?2:i-2;
  return {statusCode:200,body:Buffer.concat([image,Buffer.from([byte])])};
 };
 const r=await check({...c,apiKey:KEY});safe(r);
 assert.equal(r.inspectedImageCount,12);
 assert.equal(r.distinctImageHashCount,10);
 assert.equal(r.duplicateImageExtraFileCount,2);
 assert.equal(r.duplicateImageGroupCount,2);
 assert.deepEqual(r.duplicateImageGroupSizes,{'2':2});
 assert.equal(r.duplicateImageContentRequiresManualReview,true);
 assert.equal(r.contractSignedVerified,false);
 for(const prohibited of ['SYNTHETIC_RESPONSE_', 'NOT_REAL_','storage.tally.so',
  'accessToken','PRIVATE_PERSON_DATA'])
  assert.equal(JSON.stringify(r).includes(prohibited),false);
});

test('triple-repeat distribution distinguished from two pairs without identifying people',async()=>{
 const c=clients();
 c.getImage=async request=>{
  const i=Number(new URL(request.url).searchParams.get('id').slice(3));
  const byte=i<3?0:i-2;
  return {statusCode:200,body:Buffer.concat([image,Buffer.from([byte])])};
 };
 const r=await check({...c,apiKey:KEY});safe(r);
 assert.equal(r.distinctImageHashCount,10);
 assert.equal(r.duplicateImageExtraFileCount,2);
 assert.equal(r.duplicateImageGroupCount,1);
 assert.deepEqual(r.duplicateImageGroupSizes,{'3':1});
 assert.equal(r.duplicateImageContentRequiresManualReview,true);
});

test('unique image bytes do not cause manual-duplicate warning',async()=>{
 const c=clients();
 c.getImage=async request=>{
  const i=Number(new URL(request.url).searchParams.get('id').slice(3));
  return {statusCode:200,body:Buffer.concat([image,Buffer.from([i])])};
 };
 const r=await check({...c,apiKey:KEY});safe(r);
 assert.equal(r.distinctImageHashCount,12);
 assert.equal(r.duplicateImageExtraFileCount,0);
 assert.equal(r.duplicateImageGroupCount,0);
 assert.deepEqual(r.duplicateImageGroupSizes,{});
 assert.equal(r.duplicateImageContentRequiresManualReview,false);
});
