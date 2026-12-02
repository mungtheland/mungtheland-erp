'use strict';
// Separate loopback TEST ONLY V2 server. No production routes or Tally writes.
// Issuance disabled unless the operator explicitly opts in before startup.
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {PROJECT}=require('./dev-tally-test-only-pair-readonly');
const {readPartnerSubjectIds,createPartnerPaymentAuthenticator,createFirebasePartnerAccountStore}=require('./partner-payment-authenticate');
const {TARGET_SERVICE_ACCOUNT,createFirebaseAdminImpersonatedCredential}=require('./firebase-admin-impersonated-credential');
const {createV2IssuePreflight}=require('./dev-test-only-v2-preflight');
const {openV2LocalLedger}=require('./dev-test-only-v2-ledger');
const {createV2Issuer}=require('./dev-test-only-v2-issuer');
const {createV2Verifier,publicV2Verification}=require('./dev-test-only-v2-verifier');
const PORT=8791;
const safe=(reason,extra={})=>Object.freeze({status:'NEEDS_REVIEW',reason,environment:'DEV_TEST_ONLY',
 authenticatedCoOwnerVerified:false,issueBaselineVerified:false,storageAclVerified:false,
 ledgerEmpty:false,issueEnabled:false,tokenIssued:false,externalWrites:0,newSpendKrw:0,
 referenceWasIssuedByServerVerified:false,referenceTamperProof:false,referenceReplayProtected:false,
 legallyValidContractVerified:false,independentSettlementVerified:false,erpApproved:false,
 paymentEligible:false,passIssuable:false,deploymentAllowed:false,...extra});
const HEADERS={'Cache-Control':'no-store','Pragma':'no-cache','Referrer-Policy':'no-referrer',
 'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY'};
const CSP="default-src 'none'; script-src 'self' 'unsafe-inline' https://www.gstatic.com; connect-src 'self' https://*.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'";
function validateConfig(env=process.env){
 if(env.GOOGLE_CLOUD_PROJECT&&env.GOOGLE_CLOUD_PROJECT!==PROJECT||
  env.GCLOUD_PROJECT&&env.GCLOUD_PROJECT!==PROJECT||env.FIREBASE_CONFIG||
  env.FIREBASE_AUTH_EMULATOR_HOST||env.NODE_TLS_REJECT_UNAUTHORIZED==='0')
  throw Error('V2_PROJECT_SCOPE_DENIED');
 const flag=env.MD_TEST_ONLY_V2_ISSUE_ENABLED;
 if(flag!==undefined&&flag!=='NO'&&flag!=='YES')throw Error('V2_ISSUE_FLAG_INVALID');
 const key=env.MD_DEV_TALLY_API_KEY;
 if(typeof key!=='string'||key.length<12||key.length>4096||/[\r\n]/.test(key))
  throw Error('V2_API_KEY_REQUIRED');
 return {apiKey:key,issueEnabled:flag==='YES',allowedSubjectIds:readPartnerSubjectIds(env)};
}
function createV2Handler({port=PORT,preflight,issuer,verifier,ledger,issueEnabled=false,html}={}){
 if(typeof preflight?.inspect!=='function'||typeof issuer?.issue!=='function'||
  typeof ledger?.inspect!=='function'||typeof issueEnabled!=='boolean'||typeof html!=='string'||
  (issueEnabled&&typeof verifier?.verify!=='function'))
  throw Error('V2_HANDLER_CONFIGURATION_INVALID');
 const hosts=new Set(['localhost:'+port,'127.0.0.1:'+port]);
 let issuing=false;
 function send(res,code,body){
  res.writeHead(code,{...HEADERS,'Content-Type':'application/json; charset=utf-8'});
  res.end(JSON.stringify(body));
 }
 function deny(res,code,reason){send(res,code,safe(reason,{issueEnabled}));}
 async function requestBody(req){
  if(req.headers['content-type']!=='application/json'||req.headers['transfer-encoding']!==undefined)
   throw Error('V2_BODY_INVALID');
  const length=Number(req.headers['content-length']);
  if(!Number.isInteger(length)||length<2||length>128)throw Error('V2_BODY_INVALID');
  const chunks=[];let size=0;
  for await(const chunk of req){size+=chunk.length;if(size>128)throw Error('V2_BODY_INVALID');chunks.push(chunk);}
  if(size!==length)throw Error('V2_BODY_INVALID');
  const data=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if(!data||typeof data!=='object'||Array.isArray(data))throw Error('V2_BODY_INVALID');
  return data;
 }
 return async function handle(req,res){
  const host=req.headers.host;
  if(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket?.remoteAddress)||!hosts.has(host))
   return deny(res,403,'V2_LOOPBACK_REQUIRED');
  if(req.url==='/'&&req.method==='GET'){
   res.writeHead(200,{...HEADERS,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':CSP});
   res.end(html);return;
  }
  if(!['/api/v2/preflight','/api/v2/issue','/api/v2/verify'].includes(req.url))return deny(res,404,'V2_ROUTE_DENIED');
  if(req.method!=='POST')return deny(res,405,'V2_METHOD_DENIED');
  if(req.headers.origin!=='http://'+host||req.headers['sec-fetch-site']!=='same-origin')
   return deny(res,403,'V2_ORIGIN_DENIED');
  const match=typeof req.headers.authorization==='string'&&/^Bearer ([^\s]{1,4096})$/.exec(req.headers.authorization);
  if(!match)return deny(res,401,'V2_AUTH_REQUIRED');
  if(req.url==='/api/v2/issue'&&!issueEnabled)return deny(res,403,'V2_ISSUANCE_LOCKED');
  let data;
  try{data=await requestBody(req);}catch(_){return deny(res,400,'V2_BODY_INVALID');}
  if(req.url==='/api/v2/preflight'){
   if(Object.keys(data).length)return deny(res,400,'V2_BODY_INVALID');
   try{
    const r=await preflight.inspect({idToken:match[1]});
    // No arbitrary private data, diagnostics or source values cross this boundary.
    if(r.authenticatedCoOwnerVerified!==true)return deny(res,403,'V2_CO_OWNER_REQUIRED');
    if(r.issueBaselineVerified!==true)return send(res,409,safe(r.reason,{
     authenticatedCoOwnerVerified:true,getRequests:r.getRequests,issueEnabled}));
    const state=ledger.inspect(),empty=state.reserved===false&&state.consumed===false;
    return send(res,empty?200:409,safe(empty?'V2_LIVE_PREFLIGHT_VERIFIED':'V2_ALREADY_RESERVED',{
     authenticatedCoOwnerVerified:true,issueBaselineVerified:true,storageAclVerified:true,
     ledgerEmpty:empty,issueEnabled,getRequests:3,intakeCompletedCount:1,paymentSubmissionCount:0,hiddenFieldCount:2}));
   }catch(_){return deny(res,503,'V2_PREFLIGHT_UNAVAILABLE');}
  }
  if(req.url==='/api/v2/verify'){
   if(Object.keys(data).length!==1||data.confirm!=='VERIFY_ONE_TEST_ONLY_SUBMISSION')
    return deny(res,400,'V2_EXPLICIT_CONFIRMATION_REQUIRED');
   if(typeof verifier?.verify!=='function')return deny(res,503,'V2_VERIFIER_UNAVAILABLE');
   if(issuing)return deny(res,409,'V2_OPERATION_IN_PROGRESS');
   issuing=true;
   try{
    const r=publicV2Verification(await verifier.verify({idToken:match[1]}));
    return send(res,r.localTokenConsumed?200:r.reason==='V2_CO_OWNER_REQUIRED'?403:409,r);
   }catch(_){return send(res,503,publicV2Verification({reason:'V2_CONSUME_OUTCOME_UNKNOWN',localWriteConfirmed:null}));}
   finally{issuing=false;}
  }
  if(Object.keys(data).length!==1||data.confirm!=='ISSUE_ONE_TEST_ONLY_TOKEN')
   return deny(res,400,'V2_EXPLICIT_CONFIRMATION_REQUIRED');
  if(issuing)return deny(res,409,'V2_ISSUE_IN_PROGRESS');
  issuing=true;
  try{
   const result=await issuer.issue({idToken:match[1]});
   const r=result?.report;
   if(r?.tokenIssued!==true||r.localWriteConfirmed!==true)
    return send(res,409,{report:safe(r?.reason||'V2_ISSUE_UNAVAILABLE',{
     localWriteConfirmed:r?.localWriteConfirmed===null?null:false,issueEnabled})});
   const u=new URL(result.privateLaunchUrl);
   if(u.origin!=='https://tally.so'||u.pathname!=='/r/OQ5zYk'||u.username||u.password||u.hash||
    [...u.searchParams.keys()].sort().join(',')!=='testIntakeSubmissionId,testLinkToken'||
    !/^[A-Za-z0-9_-]{1,160}$/.test(u.searchParams.get('testIntakeSubmissionId')||'')||
    !/^[A-Za-z0-9_-]{43}$/.test(u.searchParams.get('testLinkToken')||''))
    throw Error('V2_LAUNCH_INVALID');
   return send(res,200,{report:safe('V2_TOKEN_RESERVED_ONLY',{tokenIssued:true,localWriteConfirmed:true,
    authenticatedCoOwnerVerified:true,issueEnabled}),privateLaunchUrl:u.toString()});
  }catch(_){return send(res,503,{report:safe('V2_ISSUE_OUTCOME_UNKNOWN',{localWriteConfirmed:null,issueEnabled})});}
  finally{issuing=false;}
 };
}
async function main(){
 const config=validateConfig();
 const ledger=openV2LocalLedger({mode:'DEV_TEST_ONLY_LOCAL',projectId:PROJECT});
 let app,server;
 try{
  const state=ledger.inspect();
  if(config.issueEnabled&&(state.reserved||state.consumed))throw Error('V2_ALREADY_RESERVED');
  const {initializeApp,deleteApp}=require('firebase-admin/app');
  const {getAuth}=require('firebase-admin/auth');
  const credential=await createFirebaseAdminImpersonatedCredential({targetServiceAccount:TARGET_SERVICE_ACCOUNT});
  await credential.getAccessToken();
  app=initializeApp({credential,projectId:PROJECT},'v2-test-only-'+randomUUID());
  const firebaseAuth=getAuth(app);
  const authenticate=createPartnerPaymentAuthenticator({firebaseAuth,projectId:PROJECT,
   partnerSubjectIds:config.allowedSubjectIds,accountStore:createFirebasePartnerAccountStore({
    firebaseAuth,partnerSubjectIds:config.allowedSubjectIds})});
  const preflight=createV2IssuePreflight({mode:'DEV_TEST_ONLY_READ_ONLY',projectId:PROJECT,
   apiKey:config.apiKey,authenticate,allowedSubjectIds:config.allowedSubjectIds});
  const issuer=createV2Issuer({mode:'DEV_TEST_ONLY_LOCAL',projectId:PROJECT,apiKey:config.apiKey,
   authenticate,allowedSubjectIds:config.allowedSubjectIds,ledger});
  const verifier=createV2Verifier({mode:'DEV_TEST_ONLY_LOCAL',projectId:PROJECT,apiKey:config.apiKey,
   authenticate,allowedSubjectIds:config.allowedSubjectIds,ledger});
  const handle=createV2Handler({preflight,issuer,verifier,ledger,issueEnabled:config.issueEnabled,
   html:fs.readFileSync(path.join(__dirname,'dev-test-only-v2-login.html'),'utf8')});
  server=http.createServer((req,res)=>{void handle(req,res).catch(()=>{
   if(!res.headersSent)res.writeHead(500,HEADERS);if(!res.writableEnded)res.end();
  });});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(PORT,'127.0.0.1',resolve);});
  process.stdout.write('V2_TEST_ONLY_SERVER=http://localhost:8791/\nISSUANCE_ENABLED='+config.issueEnabled+'\nDEPLOYMENT_ALLOWED=false\n');
  const stop=()=>server.close(async()=>{ledger.close();await deleteApp(app).catch(()=>{});process.exit(0);});
  process.once('SIGINT',stop);process.once('SIGTERM',stop);
 }catch(_){if(server?.listening)server.close();ledger.close();if(app)await require('firebase-admin/app').deleteApp(app).catch(()=>{});throw Error('V2_STARTUP_BLOCKED');}
}
if(require.main===module)main().catch(()=>{process.stderr.write('V2_STARTUP_BLOCKED; no source values emitted\n');process.exitCode=1;});
module.exports={PORT,validateConfig,createV2Handler};
