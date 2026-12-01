'use strict';
// Read-only, PRIVATE schema-shape diagnostic for current DEV Tally TEXT blocks.
// Never outputs form block values, customer data, arbitrary property names,
// HTML, signed URLs, secrets, or submitted answers. Explicitly does not
// authenticate old published versions or customer-displayed contract terms.
const {FORM_ID,API_PATH,API_VERSION,PROJECT}=
 require('./dev-tally-form-metadata-readonly');
const MAX_BODY_BYTES=8*1024*1024;
const KEYWORDS=Object.freeze([
 'payload','html','text','title','content','value','safeHTMLSchema','children','nodes',
 'data','richText','raw','document','body','markdown','editorState',
 'contentHtml','htmlContent','textContent','delta','paragraphs',
 'properties','blocks','node','attrs','type','groupType','groupUuid',
 'uuid','isHidden','elements','items','editor','ops','attributes'
]);
const ALLOWED=new Set(KEYWORDS);
const denied=(reason,meta={})=>Object.freeze({
 status:'NEEDS_REVIEW',reason,environment:'DEV',projectId:PROJECT,
 sourceFormId:FORM_ID,readOnly:true,writes:0,initialNewSpendBudgetKrw:0,
 productionFormUntouched:true,currentTextBlockStructureObserved:false,
 currentFormContentVerified:false,publishedRevisionVerified:false,
 submissionTimeTermsVerified:false,webhookHmacVerified:false,
 originalSignedContractArchived:false,contractSignedVerified:false,
 paymentEligible:false,passIssuable:false,deploymentAllowed:false,...meta
});
function valueKind(v){
 if(v===null)return 'null';
 if(Array.isArray(v))return 'array';
 if(typeof v==='string')return 'string';
 if(typeof v==='number')return 'number';
 if(typeof v==='boolean')return 'boolean';
 if(v&&typeof v==='object')return 'object';
 return 'other';
}
const inc=(map,key,by=1)=>{map[key]=(map[key]||0)+by;};
function analyzeDevTextShape(raw){
 if(FORM_ID!=='OQGrdk'||!raw||typeof raw!=='object'||
    Array.isArray(raw))
  return denied('DEV_TEXT_SHAPE_INVALID_FORM_RESPONSE');
 const form=raw.data&&typeof raw.data==='object'&&
  !Array.isArray(raw.data)&&Array.isArray(raw.data.blocks)?raw.data:raw;
 if((form.id||form.formId)!==FORM_ID||
    !Array.isArray(form.blocks)||form.blocks.length<1||
    form.blocks.length>2500)
  return denied('DEV_TEXT_SHAPE_NOT_CURRENT_DEV');
 const blocks=form.blocks.filter(b=>b&&typeof b==='object'&&
  !Array.isArray(b)&&b.type==='TEXT');
 if(blocks.length===0||blocks.length>300)
  return denied('DEV_TEXT_SHAPE_TEXT_BLOCK_COUNT_INVALID',{
   textBlockCount:blocks.length
  });
 const directFieldPresence={},rootPayloadFieldPresence={},
       knownNestedPathKinds={},payloadRootKinds={};
 let invalidBlocks=0,unknownDirectKeys=0,unknownPayloadKeys=0,
   maxPayloadDepthCapped=0,htmlStringAnyDepthBlocks=0,
   anyStringUnderPayloadBlocks=0,payloadValueTotalBytes=0;
 function inspectNode(v,depth,path,visited){
  if(depth>4){maxPayloadDepthCapped++;return;}
  if(!v||typeof v!=='object'||visited.has(v))return;
  visited.add(v);
  if(Array.isArray(v)){
   inc(knownNestedPathKinds,path+'.arrayItems('+Math.min(v.length,100)+')');
   for(const item of v.slice(0,100)){
    const kind=valueKind(item);
    inc(knownNestedPathKinds,path+'.item#'+kind);
    if(kind==='object'||kind==='array')inspectNode(item,depth+1,path+'.item',visited);
   }
  }else{
   for(const [key,child] of Object.entries(v).slice(0,100)){
    if(!ALLOWED.has(key))continue;
    const newPath=path+'.'+key,kind=valueKind(child);
    inc(knownNestedPathKinds,newPath+'#'+kind);
    if(kind==='string')payloadValueTotalBytes+=Buffer.byteLength(child,'utf8');
    if(kind==='object'||kind==='array')inspectNode(child,depth+1,newPath,visited);
   }
  }
  visited.delete(v);
 }
 for(const block of blocks){
  if(!block.uuid||typeof block.uuid!=='string')invalidBlocks++;
  for(const key of Object.keys(block)){
   if(ALLOWED.has(key))inc(directFieldPresence,key);
   else unknownDirectKeys++;
  }
  const p=block.payload;
  inc(payloadRootKinds,valueKind(p));
  if(p&&typeof p==='object'&&!Array.isArray(p)){
   for(const key of Object.keys(p)){
    if(ALLOWED.has(key))inc(rootPayloadFieldPresence,key);
    else unknownPayloadKeys++;
   }
   const textFields=['html','text','title','value','content','body',
    'markdown','richText','data'];
   if(textFields.some(key=>typeof p[key]==='string'&&p[key].length>0))
    anyStringUnderPayloadBlocks++;
  }
  // Deep shape counts for recognized names only, no values or untrusted keys.
  inspectNode(p,0,'payload',new Set());
  // This signal only identifies an HTML-looking STRING in static TEXT
  // payload; does NOT claim it is contractual, published or displayed.
  let htmlFound=false;
  function findHtml(x,depth,seen){
   if(depth>4||x===null||typeof x!=='object'||seen.has(x))return;
   seen.add(x);
   if(Array.isArray(x)){for(const z of x.slice(0,100))findHtml(z,depth+1,seen)}
   else for(const [k,v] of Object.entries(x).slice(0,100)){
    if(!ALLOWED.has(k))continue;
    if(k==='html'&&typeof v==='string'&&v.length>0)htmlFound=true;
    else if(v&&typeof v==='object')findHtml(v,depth+1,seen);
   }
   seen.delete(x);
  }
  findHtml(p,0,new Set());
  if(htmlFound)htmlStringAnyDepthBlocks++;
 }
 const sorted=o=>Object.freeze(Object.fromEntries(
  Object.entries(o).sort(([a],[b])=>a.localeCompare(b))
 ));
 return denied('DEV_CURRENT_TEXT_BLOCK_STRUCTURE_ONLY',{
  currentTextBlockStructureObserved:true,
  textBlockCount:blocks.length,invalidTextBlockCount:invalidBlocks,
  payloadRootKinds:sorted(payloadRootKinds),
  directFieldPresence:sorted(directFieldPresence),
  payloadFieldPresence:sorted(rootPayloadFieldPresence),
  knownNestedPathKinds:sorted(knownNestedPathKinds),
  unknownDirectFieldInstances:unknownDirectKeys,
  unknownPayloadFieldInstances:unknownPayloadKeys,
  htmlStringAnyDepthBlocks,
  anyStringUnderPayloadBlocks,
  inspectedKnownStringByteCount:payloadValueTotalBytes,
  maxPayloadDepthCapped,
  noRawFormValuesReturned:true
 });
}
async function inspectWithGet({get,apiKey,projectId=PROJECT}={}){
 if(projectId!==PROJECT||typeof get!=='function'||
   typeof apiKey!=='string'||apiKey.length<12||apiKey.length>4096||
   /[\r\n]/.test(apiKey))
  return denied('DEV_TEXT_SHAPE_GET_NOT_CONFIGURED');
 let r;
 try{r=await get({method:'GET',hostname:'api.tally.so',path:API_PATH,
   headers:Object.freeze({
    Authorization:'Bearer '+apiKey,
    'tally-version':API_VERSION,Accept:'application/json'
   })});
 }catch(_){return denied('DEV_TEXT_SHAPE_GET_UNAVAILABLE');}
 if(!r||!Number.isInteger(r.statusCode)||r.statusCode<100||
     r.statusCode>599)
  return denied('DEV_TEXT_SHAPE_HTTP_INVALID');
 if(r.statusCode!==200)
  return denied('DEV_TEXT_SHAPE_HTTP_ERROR',{httpStatus:r.statusCode});
 if(typeof r.body!=='string'||r.body.length===0||
    Buffer.byteLength(r.body,'utf8')>MAX_BODY_BYTES)
  return denied('DEV_TEXT_SHAPE_BODY_INVALID');
 try{return analyzeDevTextShape(JSON.parse(r.body));}
 catch(_){return denied('DEV_TEXT_SHAPE_BODY_PARSE_FAILED');}
}
module.exports={FORM_ID,API_PATH,KEYWORDS,analyzeDevTextShape,inspectWithGet};
