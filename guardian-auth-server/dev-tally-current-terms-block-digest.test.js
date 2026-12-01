'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {FORM_ID,API_PATH,inspectDevCurrentFormTerms:inspect,
 inspectDevCurrentFormWithGet:read}=
 require('./dev-tally-current-terms-block-digest');
const KEY='ONLY_FAKE_TEST_BEARER_SECRET_NOT_REAL';
function fixture(){
 return {id:FORM_ID,updatedAt:'2026-12-01T09:30:00Z',
  name:'DEV FORM PRIVATE INTERNAL LABEL',
  blocks:[
   {uuid:'synthetic-form-title-00001',type:'FORM_TITLE',
    payload:{html:'<h1>멍더랜드 이용계약서</h1>'}},
   ...Array.from({length:8},(_,i)=>({
    uuid:'synthetic-terms-block-'+(i+1),type:'PARAGRAPH',
    payload:{html:'<p>제'+(i+1)+'조 PRIVATE-CONTRACT-CONTENT-'+(i+1)+'</p>'}
   })),
   {uuid:'synthetic-effective-text',type:'PARAGRAPH',
    payload:{html:'버전 1.1 시행일 2026.12.07'}},
   {uuid:'synthetic-consent-field',type:'CHECKBOX',
    payload:{text:'제1조부터 제8조까지 확인하고 동의합니다'}},
   {uuid:'synthetic-privacy-question',type:'INPUT_TEXT',
    payload:{html:'PRIVATE-WEBHOOK-ANSWER-NOT_FOR_OUTPUT'}}
  ]};
}
function safe(r){
 assert.equal(r.status,'NEEDS_REVIEW');
 assert.equal(r.environment,'DEV');
 assert.equal(r.sourceFormId,'OQGrdk');
 assert.equal(r.readOnly,true);assert.equal(r.writes,0);
 assert.equal(r.initialNewSpendBudgetKrw,0);
 assert.equal(r.productionFormUntouched,true);
 for(const name of ['historicalPublishedRevisionVerified',
   'displayedTermsAtSubmissionVerified','termsEffectiveAtSubmission',
   'submissionWebhookHmacVerified','archivedTermsOriginalVerified',
   'immutableEvidenceStoreVerified','contractSignedVerified','erpApproved',
   'paymentEligible','passIssuable','deploymentAllowed'])
  assert.equal(r[name],false);
 const text=JSON.stringify(r);
 for(const value of [KEY,'PRIVATE-CONTRACT-CONTENT',
  'PRIVATE-WEBHOOK-ANSWER','Authorization','Bearer',
  'PRIVATE INTERNAL LABEL','accessToken'])
  assert.equal(text.includes(value),false);
}
test('real-shaped current form block hash never claims historical acceptance',()=>{
 const r=inspect(fixture());safe(r);
 assert.equal(r.currentFormBlocksDigestObserved,true);
 assert.equal(r.currentFormBlockCount,12);
 assert.equal(r.currentFormBlocksSha256.length,64);
 assert.deepEqual(r.possibleClauseNumbers,[1,2,3,4,5,6,7,8]);
 assert.deepEqual(r.currentVersionTextHints,['1.1']);
 assert.equal(r.expectedEffectiveDateMentionedInText,true);
 assert.equal(r.currentSourceIsNotHistoricalVersion,true);
});
test('key order independent but change of contract clause changes digest',()=>{
 const a=fixture(),base=inspect(a),resorted=JSON.parse(JSON.stringify(a));
 const block=resorted.blocks[1];
 resorted.blocks[1]={payload:block.payload,type:block.type,uuid:block.uuid};
 const b=inspect(resorted);safe(b);
 assert.equal(base.currentFormBlocksSha256,b.currentFormBlocksSha256);
 const changed=fixture();
 changed.blocks[1].payload.html='<p>제1조 ALTERED CONTENT</p>';
 const c=inspect(changed);safe(c);
 assert.notEqual(base.currentFormBlocksSha256,c.currentFormBlocksSha256);
 assert.equal(c.contractSignedVerified,false);
});
test('consent prompt 제1조부터 제8조 is not 8 actual clauses',()=>{
 const f=fixture();f.blocks=f.blocks.slice(-2);
 const r=inspect(f);safe(r);
 assert.equal(r.currentFormBlocksDigestObserved,true);
 assert.deepEqual(r.possibleClauseNumbers,[]);
});
test('future effective date text is only an observed hint',()=>{
 const f=fixture();f.blocks[9].payload.html='버전 1.0 시행일 2026.12.07';
 const r=inspect(f);safe(r);
 assert.deepEqual(r.currentVersionTextHints,['1.0']);
 assert.equal(r.expectedEffectiveDateMentionedInText,true);
 assert.equal(r.termsEffectiveAtSubmission,false);
});
test('wrong, operating, payment or stale form IDs cannot be hashed as DEV',()=>{
 for(const id of ['PRzER1','VpJWxM','F1Q94W']){
  const r=inspect({...fixture(),id});safe(r);
  assert.equal(r.currentFormBlocksDigestObserved,false);
  assert.equal(r.reason,'DEV_TERMS_CURRENT_FORM_ID_OR_BLOCKS_INVALID');
 }
});
test('empty and malformed current form structures fail closed',()=>{
 for(const f of [null,{},[],{id:FORM_ID,blocks:[]},
  {id:FORM_ID,blocks:'string'}, {id:FORM_ID,blocks:[]},
  {id:FORM_ID,blocks:Array(2501).fill(fixture().blocks[0])}]){
  const r=inspect(f);safe(r);
  assert.equal(r.currentFormBlocksDigestObserved,false);
 }
});
test('duplicate or invalid block IDs deny hash',()=>{
 for(const block of [{uuid:'../unsafe',type:'PARAGRAPH',payload:{}},
  null,{uuid:'another-valid-block',type:'PARAGRAPH',payload:'private'}]){
  const f=fixture();f.blocks[0]=block;
  const r=inspect(f);safe(r);
  assert.equal(r.reason,'DEV_TERMS_BLOCKS_NOT_VALIDATED');
 }
 const f=fixture();f.blocks[1].uuid=f.blocks[0].uuid;
 const x=inspect(f);safe(x);
 assert.equal(x.reason,'DEV_TERMS_BLOCKS_NOT_VALIDATED');
});
test('nested Tally API form response is supported without printing schema text',()=>{
 const r=inspect({data:fixture()});safe(r);
 assert.equal(r.currentFormBlocksDigestObserved,true);
 assert.equal(r.currentFormBlockCount,12);
});
test('fixed GET uses current DEV form path only and no request body',async()=>{
 const requests=[];
 const r=await read({apiKey:KEY,get:async req=>{
  requests.push(req);return {statusCode:200,body:JSON.stringify(fixture())};
 }});
 safe(r);
 assert.equal(r.currentFormBlocksDigestObserved,true);
 assert.equal(requests.length,1);
 assert.equal(requests[0].method,'GET');
 assert.equal(requests[0].hostname,'api.tally.so');
 assert.equal(requests[0].path,'/forms/OQGrdk');
 assert.equal(API_PATH,'/forms/OQGrdk');
 assert.equal(requests[0].headers.Authorization,'Bearer '+KEY);
 assert.equal('body'in requests[0],false);
});
test('invalid key and project prevent network invocation',async()=>{
 let count=0;
 for(const args of [{apiKey:'short'},{apiKey:KEY,projectId:'production'},
  {apiKey:'HEADER\r\nINJECT'}]){
  const r=await read({...args,get:async()=>{count++;return null;}});
  safe(r);assert.equal(r.reason,'DEV_TERMS_API_KEY_OR_GET_NOT_CONFIGURED');
 }
 assert.equal(count,0);
});
test('network exceptions, HTTP errors and invalid JSON do not leak',async()=>{
 for(const response of [{statusCode:404,body:'PRIVATE-CONTRACT-CONTENT'},
  {statusCode:403,body:KEY},
  {statusCode:200,body:'{malformed'},
  {statusCode:200,body:''}]){
  const r=await read({apiKey:KEY,get:async()=>response});safe(r);
  assert.equal(r.currentFormBlocksDigestObserved,false);
 }
 const r=await read({apiKey:KEY,get:async()=>{
  throw Error(KEY+' PRIVATE-WEBHOOK-ANSWER');
 }});
 safe(r);assert.equal(r.reason,'DEV_TERMS_GET_UNAVAILABLE');
});
test('already-dated submission cannot be authenticated from current source',()=>{
 const r=inspect(fixture());safe(r);
 assert.equal(r.currentFormUpdatedAt,'2026-12-01T09:30:00Z');
 assert.equal(r.displayedTermsAtSubmissionVerified,false);
 assert.equal(r.termsEffectiveAtSubmission,false);
 assert.equal(r.currentSourceIsNotHistoricalVersion,true);
});


test('Tally TEXT HTML with inline span boundaries preserves clause markers and version',()=>{
 const f=fixture();
 f.blocks=[
  {uuid:'tally-text-uuid-1',type:'TEXT',
   groupType:'TEXT',payload:{html:'<p><strong>제</strong><span>1</span>조 서비스</p>'}},
  {uuid:'tally-text-uuid-2',type:'TEXT',
   groupType:'TEXT',payload:{html:'<div>제2조 입소</div><div>제3조 안전</div>'}},
  {uuid:'tally-text-uuid-3',type:'TEXT',
   groupType:'TEXT',payload:{html:'<p><span>버전 </span><b>1.0</b><span> | 시행일 </span><span>2026.12.07</span></p>'}}
 ];
 const r=inspect(f);safe(r);
 assert.equal(r.currentFormBlocksDigestObserved,true);
 assert.equal(r.textBlockCount,3);
 assert.equal(r.textBlockHtmlStringCount,3);
 assert.equal(r.staticHtmlFieldCount,3);
 assert.deepEqual(r.possibleClauseNumbers,[1,2,3]);
 assert.deepEqual(r.currentVersionTextHints,['1.0']);
 assert.equal(r.expectedEffectiveDateMentionedInText,true);
 assert.equal(r.actualTextOrHtmlOutput,false);
});
test('Tally TEXT HTML with numeric entities gets decoded for fixed non-PII markers',()=>{
 const f=fixture();
 f.blocks=[{uuid:'tally-text-uuid-1',type:'TEXT',
   groupType:'TEXT',
   payload:{html:'<p>&#xC81C;&#49;&#xC870; 약관</p><p>&#xc81c;&#50;&#xc870; 규칙</p><p>&#xBC84;&#xC804; 1.0 &#xC2DC;&#xD589;&#xC77C; 2026.12.07</p>'}
 }];
 const r=inspect(f);safe(r);
 assert.deepEqual(r.possibleClauseNumbers,[1,2]);
 assert.deepEqual(r.currentVersionTextHints,['1.0']);
 assert.equal(r.expectedEffectiveDateMentionedInText,true);
 assert.equal(r.staticHtmlNumericEntityCount,1);
});
test('question or checkbox-only contract range still cannot prove clauses',()=>{
 const f=fixture();
 f.blocks=[
  {uuid:'question-content-1',type:'QUESTION',payload:{html:'제1조부터 제8조까지 동의'}},
  {uuid:'checkbox-content-1',type:'CHECKBOX',payload:{html:'제1조부터 제8조까지 동의'}}
 ];
 const r=inspect(f);safe(r);
 assert.equal(r.currentFormBlocksDigestObserved,true);
 assert.deepEqual(r.possibleClauseNumbers,[]);
 assert.deepEqual(r.currentVersionTextHints,[]);
 assert.equal(r.textBlockHtmlStringCount,0);
});
test('empty static text diagnostics remain consistent without claiming terms absence',()=>{
 const f=fixture();
 f.blocks=[{uuid:'tally-text-uuid-1',type:'TEXT',
  payload:{html:''}},{uuid:'tally-text-uuid-2',type:'TEXT',payload:{}}];
 const r=inspect(f);safe(r);
 assert.equal(r.currentFormBlocksDigestObserved,true);
 assert.equal(r.textBlockCount,2);
 assert.equal(r.textBlockHtmlStringCount,1);
 assert.equal(r.textBlockEmptyHtmlCount,1);
 assert.equal(r.totalStaticHtmlChars,0);
 assert.equal(r.displayedTermsAtSubmissionVerified,false);
});
test('static text with arbitrary private names never appears in diagnostic fields',()=>{
 const f=fixture();
 f.blocks=[{uuid:'tally-text-uuid-1',type:'TEXT',
   payload:{html:'<p>PRIVATE-CONTRACT-CONTENT PRIVATE-PHONE PRIVATE-WEBHOOK-ANSWER</p>'}}];
 const r=inspect(f);safe(r);
 for(const privateText of ['PRIVATE-PHONE','PRIVATE-WEBHOOK-ANSWER','PRIVATE-CONTRACT-CONTENT'])
  assert.equal(JSON.stringify(r).includes(privateText),false);
 assert.equal(r.currentFormBlocksDigestObserved,true);
});


test('Tally safeHTMLSchema static TEXT tuples reveal 8 clauses without leaking text',()=>{
 const f=fixture();
 f.blocks=Array.from({length:8},(_,i)=>({
  uuid:'synthetic-schema-text-'+(i+1),type:'TEXT',
  payload:{safeHTMLSchema:[
   ['제', [['tag','span']]],
   [String(i+1),[['tag','strong']]],
   ['조 PRIVATE-CONTRACT-CONTENT '+(i+1),[['tag','span']]]
  ]}
 }));
 const r=inspect(f);safe(r);
 assert.equal(r.safeHtmlSchemaBlockCount,8);
 assert.equal(r.safeHtmlSchemaRunCount,24);
 assert.deepEqual(r.possibleClauseNumbers,[1,2,3,4,5,6,7,8]);
 assert.equal(r.currentFormBlocksDigestObserved,true);
 assert.equal(r.displayedTermsAtSubmissionVerified,false);
 assert.equal(JSON.stringify(r).includes('PRIVATE-CONTRACT-CONTENT'),false);
});
test('safeHTMLSchema repeated mixed spans join version and effective date',()=>{
 const f=fixture();
 f.blocks=[{uuid:'synthetic-schema-text-version',type:'TEXT',
  payload:{safeHTMLSchema:[
   ['멍더랜드 이용계약서 | '],
   ['버'],['전'],[' '],['1.0'],
   [' | 시행일 '],['2026'],['.12'],['.07']
  ]}}];
 const r=inspect(f);safe(r);
 assert.deepEqual(r.currentVersionTextHints,['1.0']);
 assert.equal(r.expectedEffectiveDateMentionedInText,true);
 assert.equal(r.safeHtmlSchemaBlockCount,1);
 assert.equal(r.actualTextOrHtmlOutput,false);
});
test('malformed safeHTMLSchema rejects schema extraction but leaves gate closed',()=>{
 for(const schema of [
  {text:'PRIVATE-CONTRACT-CONTENT'},
  [['제1조'],['PRIVATE-INJECT',{},42,66]],
  [null], [['PRIVATE-SECRET',[]],{value:'PRIVATE_NAME'}],
  Array(3001).fill(['a'])
 ]){
  const f=fixture();
  f.blocks=[{uuid:'synthetic-schema-text-bad',type:'TEXT',
   payload:{safeHTMLSchema:schema}}];
  const r=inspect(f);safe(r);
  assert.equal(r.safeHtmlSchemaBlockCount,0);
  assert.equal(r.safeHtmlSchemaInvalidCount,1);
  assert.deepEqual(r.possibleClauseNumbers,[]);
  assert.equal(r.contractSignedVerified,false);
 }
});
test('formatting attributes cannot fabricate displayed clauses',()=>{
 const f=fixture();
 f.blocks=[{uuid:'synthetic-schema-metadata-only',type:'TEXT',
  payload:{safeHTMLSchema:[['PRIVATE-NONCONTRACT-TEXT',
   [['href','https://example.invalid/제1조'],['style','버전 1.0 시행일 2026.12.07']]]]}}];
 const r=inspect(f);safe(r);
 assert.deepEqual(r.possibleClauseNumbers,[]);
 assert.deepEqual(r.currentVersionTextHints,[]);
 assert.equal(r.expectedEffectiveDateMentionedInText,false);
 assert.equal(r.safeHtmlSchemaRunCount,1);
});


test('nested safeHTMLSchema runs count actual eight clause headings',()=>{
 const f=fixture();
 f.blocks=Array.from({length:8},(_,i)=>({
  uuid:'deep-schema-clause-'+i,type:'TEXT',groupType:'TEXT',
  payload:{safeHTMLSchema:[
    [
      [['제',[['tag','span']]], [String(i+1),[['tag','strong']]],
       ['조 실제 조항',[['tag','span']]]]
    ]
  ]}
 }));
 const r=inspect(f);safe(r);
 assert.equal(r.textBlockCount,8);
 assert.equal(r.safeHtmlSchemaTextBlockCount,8);
 assert.equal(r.safeHtmlSchemaTextBlockInvalidCount,0);
 assert.equal(r.safeHtmlSchemaBlockCount,8);
 assert.equal(r.safeHtmlSchemaRunCount,24);
 assert.deepEqual(r.possibleClauseNumbers,[1,2,3,4,5,6,7,8]);
 assert.equal(r.currentFormBlocksDigestObserved,true);
 assert.equal(r.displayedTermsAtSubmissionVerified,false);
});

test('formatting-only clause markers cannot fake nested displayed terms',()=>{
 const f=fixture();
 f.blocks=[{uuid:'nested-attrs-block',type:'TEXT',
  payload:{safeHTMLSchema:[
   [
    [['PRIVATE_OTHER_TEXT',[['title','제1조부터 제8조까지'],
      ['href','https://example.test/제3조']]]]
   ]
  ]}}];
 const r=inspect(f);safe(r);
 assert.deepEqual(r.possibleClauseNumbers,[]);
 assert.equal(r.safeHtmlSchemaTextBlockCount,1);
 assert.equal(r.currentVersionTextHints.length,0);
});

test('nested TEXT blocks are not conflated with TITLE or other rich text blocks',()=>{
 const f=fixture();
 f.blocks=[
  {uuid:'actual-contract-text',type:'TEXT',
   payload:{safeHTMLSchema:[[[['제1조',[]]]]]}},
  {uuid:'form-title-copy',type:'FORM_TITLE',
   payload:{safeHTMLSchema:[['버전 1.0',[]]]}},
  {uuid:'question-title-copy',type:'TITLE',
   payload:{safeHTMLSchema:[['질문입니다',[]]]}}
 ];
 const r=inspect(f);safe(r);
 assert.equal(r.textBlockCount,1);
 assert.equal(r.safeHtmlSchemaTextBlockCount,1);
 assert.equal(r.safeHtmlSchemaBlockCount,3);
 assert.deepEqual(r.possibleClauseNumbers,[1]);
 assert.deepEqual(r.currentVersionTextHints,['1.0']);
});

test('over-deep nested schemas are rejected and never treated as terms',()=>{
 const f=fixture();
 let deep=['제1조',[]];
 for(let i=0;i<15;i++)deep=[deep];
 f.blocks=[{uuid:'nested-too-deep',type:'TEXT',
  payload:{safeHTMLSchema:[deep]}}];
 const r=inspect(f);safe(r);
 assert.equal(r.safeHtmlSchemaTextBlockInvalidCount,1);
 assert.deepEqual(r.possibleClauseNumbers,[]);
 assert.equal(r.currentFormBlocksDigestObserved,true);
 assert.equal(r.contractSignedVerified,false);
});

test('all current-form hashes remain tied to full blocks rather than parser text extraction',()=>{
 const f=fixture();
 f.blocks=[{uuid:'nested-hash-stable',type:'TEXT',
  payload:{safeHTMLSchema:[[[['버전 ',[]],['1.0',[]]]]]}}];
 const a=inspect(f),b=inspect(f);safe(a);safe(b);
 assert.equal(a.currentFormBlocksSha256,b.currentFormBlocksSha256);
 assert.equal(a.currentFormBlocksDigestObserved,true);
 assert.equal(a.historicalPublishedRevisionVerified,false);
});


test('standalone HEADING1 contract header is read as a static clause marker',()=>{
 const f=fixture();
 f.blocks=[
  {uuid:'safe-heading1-test',type:'HEADING1',
   payload:{safeHTMLSchema:[['제1조 서비스',[]]]}},
  {uuid:'safe-text-test',type:'TEXT',
   payload:{safeHTMLSchema:[[['제2조 안전',[]]]]}}
 ];
 const r=inspect(f);safe(r);
 assert.deepEqual(r.possibleClauseNumbers,[1,2]);
 assert.equal(r.safeHtmlSchemaBlockCount,2);
 assert.equal(r.safeHtmlSchemaTextBlockCount,1);
});


test('invalid TEXT schema reports fixed failure reason only, not original data',()=>{
 const forms=[
  {schema:[['제1조','PRIVATE-CONTRACT-CONTENT'.repeat(1000)]],
   code:'RUN_HAS_UNSUPPORTED_METADATA_TYPE'},
  {schema:[[['제1조']],{privateName:'PRIVATE-CONTRACT-CONTENT'}],
   code:'CONTAINER_HAS_NON_ARRAY_ITEM'},
  {schema:{text:'PRIVATE-CONTRACT-CONTENT'},code:'ROOT_NOT_ARRAY'},
  {schema:[['PRIVATE-CONTRACT-CONTENT',[],[],[]]],
   code:'RUN_TOO_MANY_MEMBERS'}
 ];
 for(const {schema,code} of forms){
  const x=fixture();
  x.blocks=[{uuid:'safe-invalid-schema-block',type:'TEXT',
   payload:{safeHTMLSchema:schema}}];
  const result=inspect(x);safe(result);
  assert.equal(result.safeHtmlSchemaTextBlockCount,0);
  assert.equal(result.safeHtmlSchemaTextBlockInvalidCount,1);
  assert.equal(result.safeHtmlSchemaTextInvalidReasons[code],1);
  assert.deepEqual(result.possibleClauseNumbers,[]);
  assert.equal(result.contractSignedVerified,false);
  assert.equal(JSON.stringify(result).includes('PRIVATE-CONTRACT-CONTENT'),false);
 }
});

test('TEXT-only failure reason count separate from non-TEXT types',()=>{
 const x=fixture();
 x.blocks=[
  {uuid:'safe-invalid-text',type:'TEXT',
   payload:{safeHTMLSchema:[['TEXT','PRIVATE_METADATA'.repeat(1000)]]}},
  {uuid:'safe-invalid-title',type:'TITLE',
   payload:{safeHTMLSchema:[['TITLE','PRIVATE_METADATA'.repeat(1000)]]}}
 ];
 const r=inspect(x);safe(r);
 assert.equal(r.safeHtmlSchemaInvalidCount,2);
 assert.equal(r.safeHtmlSchemaTextBlockInvalidCount,1);
 assert.equal(r.safeHtmlSchemaInvalidReasons.RUN_HAS_UNSUPPORTED_METADATA_TYPE,2);
 assert.equal(r.safeHtmlSchemaTextInvalidReasons.RUN_HAS_UNSUPPORTED_METADATA_TYPE,1);
});


test('six TEXT blocks with Tally plain-object format metadata parse clauses 1-6',()=>{
 const f=fixture();
 f.blocks=Array.from({length:6},(_,i)=>({
  uuid:'tally-object-metadata-contract-'+i,type:'TEXT',
  payload:{safeHTMLSchema:[
   ['제'+(i+1)+'조 계약서 본문 PRIVATE-CONTRACT-CONTENT',
    {tag:'p',className:'PRIVATE_PERSON_NAME',href:'https://example.invalid/accessToken=private'}]
  ]}
 }));
 const r=inspect(f);safe(r);
 assert.equal(r.safeHtmlSchemaTextBlockCount,6);
 assert.equal(r.safeHtmlSchemaTextBlockInvalidCount,0);
 assert.equal(r.safeHtmlSchemaObjectMetadataRunCount,6);
 assert.deepEqual(r.possibleClauseNumbers,[1,2,3,4,5,6]);
 assert.equal(r.currentFormBlocksDigestObserved,true);
 assert.equal(r.contractSignedVerified,false);
 assert.equal(JSON.stringify(r).includes('PRIVATE_PERSON_NAME'),false);
 assert.equal(JSON.stringify(r).includes('PRIVATE-CONTRACT-CONTENT'),false);
});
test('mixed array and object formatting metadata preserve only the visible first string',()=>{
 const f=fixture();
 f.blocks=[{uuid:'tally-mixed-format-metadata',type:'TEXT',payload:{
  safeHTMLSchema:[['제1조 ',{}],['제2조 ',[['tag','span']]],
   ['버전 1.0 시행일 2026.12.07',{secret:'제3조'}]]
 }}];
 const r=inspect(f);safe(r);
 assert.equal(r.safeHtmlSchemaTextBlockCount,1);
 assert.equal(r.safeHtmlSchemaObjectMetadataRunCount,2);
 assert.deepEqual(r.possibleClauseNumbers,[1,2]);
 assert.deepEqual(r.currentVersionTextHints,['1.0']);
 assert.equal(r.expectedEffectiveDateMentionedInText,true);
 assert.equal(r.displayedTermsAtSubmissionVerified,false);
});
test('scalar formatting metadata types are ignored and only visible first string is used',()=>{
 for(const meta of [true,false,0,7,'PRIVATE-CONTRACT-CONTENT']){
  const f=fixture();
  f.blocks=[{uuid:'tally-primitive-format-metadata',type:'TEXT',
   payload:{safeHTMLSchema:[['제1조',meta]]}}];
  const r=inspect(f);safe(r);
  assert.equal(r.safeHtmlSchemaTextBlockInvalidCount,0);
  assert.equal(r.safeHtmlSchemaPrimitiveMetadataRunCount,1);
  assert.equal(r.safeHtmlSchemaPrimitiveMetadataTypes[typeof meta],1);
  assert.deepEqual(r.possibleClauseNumbers,[1]);
  assert.equal(r.passIssuable,false);
  assert.equal(JSON.stringify(r).includes('PRIVATE-CONTRACT-CONTENT'),false);
 }
});
test('oversized scalar metadata remains rejected without leaking it',()=>{
 const f=fixture();
 f.blocks=[{uuid:'oversized-metadata',type:'TEXT',
  payload:{safeHTMLSchema:[['제1조','PRIVATE-CONTRACT-CONTENT'.repeat(1000)]]}}];
 const r=inspect(f);safe(r);
 assert.equal(r.safeHtmlSchemaTextBlockInvalidCount,1);
 assert.equal(r.safeHtmlSchemaTextInvalidReasons.RUN_HAS_UNSUPPORTED_METADATA_TYPE,1);
 assert.deepEqual(r.possibleClauseNumbers,[]);
});
