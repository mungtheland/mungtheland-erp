'use strict';
/**
 * Loopback-only development API. Requires Application Default Credentials
 * and a pre-provisioned, server-owned guardian mapping; never maps the
 * currently logged-in user automatically.
 */
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const {createGuardianAuthenticator}=require('./authenticate');
const {createGuardianBookingHttpHandler}=require('./booking-http');
const {createArrivalRequestService}=require('./arrival-request');
const {createStaffAuthenticator}=require('./staff-authenticate');
const {createPartnerPaymentAuthenticator,createFirebasePartnerAccountStore,readPartnerSubjectIds}=require('./partner-payment-authenticate');
const {createPartnerPaymentAuthCheckHandler}=require('./partner-payment-auth-http');
const {createDevIntakeLinkNodeRoute}=require('./tally-payment-intake-link-node-route');
const {createDevPaymentReviewService,createDevPaymentReviewHttpHandler}=require('./dev-payment-review-list');
const {createDevPaymentConfirmationDryRun}=require('./dev-payment-confirmation-dry-run');
const {createDevPaymentConfirmationPreviewHttpHandler}=require('./dev-payment-confirmation-preview-http');
const {createDevPaymentEvidenceEventReadiness}=require('./dev-payment-evidence-event-readiness');
const {createDevErpMappingReadiness}=require('./dev-erp-mapping-readiness');
const {createDevIntakeContractSourceReadiness}=require('./dev-intake-contract-source-readiness');
const {createDevErpContractReview}=require('./dev-erp-contract-review');
const {createDevErpContractHttpHandler}=require('./dev-erp-contract-http');
const {createStaffArrivalService}=require('./staff-arrival');
const {createStaffArrivalHttpHandler}=require('./staff-arrival-http');
const {createStaffAttendanceService}=require('./staff-attendance');
const {createIsolatedAttendanceStore}=require('./isolated-attendance-store');
const {createFirestoreAttendanceStore}=require('./firestore-attendance-store');
const {createIsolatedSheetsBookingRepository,TEST_SPREADSHEET_ID}=require('./isolated-sheets-bookings');
const {
 TARGET_SERVICE_ACCOUNT,
 isSafeFirebaseAdminCredentialErrorCode,
 createFirebaseAdminImpersonatedCredential
}=require('./firebase-admin-impersonated-credential');
const projectId='mungtheland-guardian-test';
const attendanceDatabase='(default)';

function readTestServerSettings(env){
 if(env.GOOGLE_CLOUD_PROJECT!==projectId)throw Error('Wrong Google Cloud project');
 const arrivalWriteEnabled=env.MD_TEST_ARRIVAL_WRITE==='enabled';
 const attendancePersistEnabled=env.MD_TEST_ATTENDANCE_PERSIST==='enabled';
 const firestoreEnabled=env.MD_TEST_ATTENDANCE_FIRESTORE==='enabled';
 if(!firestoreEnabled)return {firestoreEnabled,arrivalWriteEnabled,attendancePersistEnabled};
 if(arrivalWriteEnabled||attendancePersistEnabled)throw Error('Cloud attendance requires Sheets writes to be disabled');
 if(env.FIRESTORE_EMULATOR_HOST||env.FIREBASE_AUTH_EMULATOR_HOST)
  throw Error('Cloud attendance cannot be combined with emulator settings');
 if(env.FIREBASE_CONFIG||(env.GCLOUD_PROJECT&&env.GCLOUD_PROJECT!==projectId))
  throw Error('Cloud attendance requires unambiguous project settings');
 const attendanceWriteBookingId=env.MD_TEST_ATTENDANCE_BOOKING_ID;
 if(typeof attendanceWriteBookingId!=='string'||!/^RSV-TEST-[A-Z0-9-]{1,59}$/.test(attendanceWriteBookingId))
  throw Error('Cloud attendance requires one explicit test booking');
 return {firestoreEnabled,arrivalWriteEnabled,attendancePersistEnabled,attendanceWriteBookingId};
}

function assertCloudAttendanceClient(db){
 const settings=db?._settings;
 if(db?.projectId!==projectId||db.databaseId!==attendanceDatabase||!settings||
  (settings.ssl!==undefined&&settings.ssl!==true)||
  (settings.servicePath!==undefined&&settings.servicePath!=='firestore.googleapis.com')||
  (settings.port!==undefined&&settings.port!==443))
  throw Error('Unexpected Firestore attendance target');
}

async function main(){
 const {firestoreEnabled,arrivalWriteEnabled,attendancePersistEnabled,attendanceWriteBookingId}=readTestServerSettings(process.env);
 const {getAuth}=require('firebase-admin/auth');
 const {initializeApp,applicationDefault}=require('firebase-admin/app');
 const {google}=require('googleapis');
 const uid=process.env.MD_TEST_GUARDIAN_UID;
 const email=process.env.MD_TEST_GUARDIAN_EMAIL;
 if(!uid||!email||!/^\S+@\S+\.\S+$/.test(email))throw Error('Explicit test UID and email are required');
 // Auth uses a dedicated, keyless impersonated service identity. Sheets keeps
 // its existing GoogleAuth/ADC path below; Firestore also retains its separate
 // ADC app because the Auth-only service account has no Firestore permissions.
 const authAppOptions={projectId};
 if(!process.env.FIREBASE_AUTH_EMULATOR_HOST){
  const firebaseCredential=await createFirebaseAdminImpersonatedCredential({targetServiceAccount:TARGET_SERVICE_ACCOUNT});
  await firebaseCredential.getAccessToken();
  authAppOptions.credential=firebaseCredential;
 }
 const authApp=initializeApp(authAppOptions,'guardian-test-auth-'+require('node:crypto').randomUUID());
 const firebaseAuth=getAuth(authApp);
 const googleAuth=new google.auth.GoogleAuth({scopes:[arrivalWriteEnabled||attendancePersistEnabled?'https://www.googleapis.com/auth/spreadsheets':'https://www.googleapis.com/auth/spreadsheets.readonly']});
 const sheets=google.sheets({version:'v4',auth:googleAuth});
 // Optional second, independently authenticated test guardian for real cross-customer denial.
 // This is an explicit, server-owned test mapping; never accept customerId from the browser.
 const otherUid=process.env.MD_TEST_OTHER_GUARDIAN_UID;
 const otherEmail=process.env.MD_TEST_OTHER_GUARDIAN_EMAIL;
 if(Boolean(otherUid)!==Boolean(otherEmail))throw Error('Both secondary test UID and email are required');
 if(otherUid&&(!/^\S+@\S+\.\S+$/.test(otherEmail)||otherUid===uid||
    otherEmail.toLowerCase()===email.toLowerCase()))throw Error('Invalid secondary test guardian');
 const accountStore={findByFirebaseUid:async candidate=>{
  if(candidate===uid)return {customerId:'CUS-TEST-001',email:email.toLowerCase(),status:'active'};
  if(otherUid&&candidate===otherUid)return {customerId:'CUS-TEST-OTHER',email:otherEmail.toLowerCase(),status:'active'};
  return null;
 }};
 const baseAuthenticate=createGuardianAuthenticator({firebaseAuth,accountStore,projectId,onDiagnostic:code=>process.stderr.write('[guardian-test] '+code+'\n')});
 const authenticateGuardian=async token=>{
  try{return await baseAuthenticate(token);}catch(_){process.stderr.write('[guardian-test] AUTH_STAGE_FAILED (token verification or test mapping)\n');throw Error('Authentication failed');}
 };
 const baseRepository=createIsolatedSheetsBookingRepository({sheets,spreadsheetId:TEST_SPREADSHEET_ID});
 const bookingRepository={listForStaff:async()=>baseRepository.listForStaff(),findByCustomerId:async customerId=>baseRepository.findByCustomerId(customerId),findById:async bookingId=>{
  try{const booking=await baseRepository.findById(bookingId);
   process.stderr.write('[guardian-test] BOOKING_STAGE_'+(booking?'FOUND':'NOT_FOUND')+'\n');return booking;
  }catch(_){process.stderr.write('[guardian-test] BOOKING_STAGE_ERROR (read-only Sheets access or schema)\n');throw Error('Booking lookup failed');}
 }};
 // Staff test identity must be explicitly provisioned by server operator.
 const staffUid=process.env.MD_TEST_STAFF_UID;
 const staffEmail=process.env.MD_TEST_STAFF_EMAIL;
 const staffId=process.env.MD_TEST_STAFF_ID;
 if([staffUid,staffEmail,staffId].some(Boolean)&&![staffUid,staffEmail,staffId].every(Boolean))throw Error('All staff test identity settings are required');
 if(staffUid&&(staffUid===uid||staffUid===otherUid||!/^\S+@\S+\.\S+$/.test(staffEmail)||!/^STAFF-[A-Z0-9-]{1,64}$/.test(staffId)))throw Error('Invalid staff test identity');
 // Optional second independently authenticated staff identity, explicitly configured server-side.
 const secondStaffUid=process.env.MD_TEST_STAFF_2_UID;
 const secondStaffEmail=process.env.MD_TEST_STAFF_2_EMAIL;
 const secondStaffId=process.env.MD_TEST_STAFF_2_ID;
 if([secondStaffUid,secondStaffEmail,secondStaffId].some(Boolean)&&![secondStaffUid,secondStaffEmail,secondStaffId].every(Boolean))throw Error('All secondary staff test identity settings are required');
 if(secondStaffUid&&(!staffUid||secondStaffUid===staffUid||secondStaffUid===uid||secondStaffUid===otherUid||
    secondStaffEmail.toLowerCase()===staffEmail.toLowerCase()||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(secondStaffEmail)||
    !/^STAFF-[A-Z0-9-]{1,64}$/.test(secondStaffId)||secondStaffId===staffId))
    throw Error('Invalid secondary staff test identity');
 const staffStore={findByFirebaseUid:async candidate=>{
  if(candidate===staffUid&&staffUid)return {staffId,email:staffEmail.toLowerCase(),status:'active'};
  if(candidate===secondStaffUid&&secondStaffUid)return {staffId:secondStaffId,email:secondStaffEmail.toLowerCase(),status:'active'};
  return null;
 }};
 const authenticateStaff=createStaffAuthenticator({firebaseAuth,accountStore:staffStore,projectId,onDiagnostic:code=>process.stderr.write('[staff-test] AUTH_'+code+'\n')});
 let authenticatePartnerPayment=null;
 try{
  const partnerSubjectIds=readPartnerSubjectIds(process.env);
  authenticatePartnerPayment=createPartnerPaymentAuthenticator({firebaseAuth,projectId,partnerSubjectIds,
   accountStore:createFirebasePartnerAccountStore({firebaseAuth,partnerSubjectIds})
  });
 }catch(_){authenticatePartnerPayment=null;}
 const handlePartnerPaymentAuthCheck=createPartnerPaymentAuthCheckHandler({authenticatePartnerPayment});
 // Explicit opt-in. Never starts with production credentials or missing owner allowlist.
 let handleDevIntakeLink=null;
 let handleDevPaymentReview=null;
 let handleDevPaymentConfirmationPreview=null;
 let handleDevErpContractReadiness=null;
 if(process.env.MD_DEV_INTAKE_LINK_ENABLED==='enabled'){
  if(!authenticatePartnerPayment)throw Error('DEV intake link requires configured partner Firebase authentication');
  const privateDirectory=process.env.MD_DEV_INTAKE_LINK_DIRECTORY;
  if(!privateDirectory||!path.isAbsolute(privateDirectory))throw Error('DEV intake link requires absolute private directory');
  // Read-only DEV Tally intake response sheet. Require exactly one matching submission ID.
  const devIntakeSpreadsheetId='1E0HjSRuAkiX1MNJBCllhewOH1kJ8pxHRHbVpccBFHnk';
  const verifyIntakeSubmission=async submissionId=>{
   if(!/^[A-Za-z0-9._:-]{1,160}$/.test(submissionId))return false;
   let response;
   try{
    response=await sheets.spreadsheets.values.get({spreadsheetId:devIntakeSpreadsheetId,range:"'시트1'!A1:A1000"});
   }catch(error){
    const code=Number(error?.code||error?.response?.status);
    const diagnostic=code===403?'DEV_INTAKE_SHEETS_ACCESS_DENIED':code===404?'DEV_INTAKE_SHEET_NOT_FOUND':code===401?'DEV_INTAKE_SHEETS_UNAUTHORIZED':code===429?'DEV_INTAKE_SHEETS_RATE_LIMIT':'DEV_INTAKE_SHEETS_READ_FAILED';
    process.stderr.write('[dev-intake-link] '+diagnostic+'\\n'.replace('\\n','\n'));
    throw Error('DEV_INTAKE_LOOKUP_FAILED');
   }
   const rows=response.data.values||[];
   if(rows[0]?.[0]!=='Submission ID')return false;
   return rows.slice(1).filter(row=>row[0]===submissionId).length===1;
  };
  handleDevIntakeLink=createDevIntakeLinkNodeRoute({
   privateDirectory,authenticatePartnerPayment,verifyIntakeSubmission,
   partnerSubjectIds:readPartnerSubjectIds(process.env)
  });
  // Read-only review: must be explicitly enabled with the DEV link store and
  // existing co-owner Firebase authenticator. No payment/write endpoints.
  const reviewService=createDevPaymentReviewService({sheets,directory:privateDirectory});
  handleDevPaymentReview=createDevPaymentReviewHttpHandler({
   service:reviewService,authenticatePartnerPayment,
   partnerSubjectIds:readPartnerSubjectIds(process.env),
   port:Number(process.env.PORT||8787)
  });
  // DEV-only confirmation PREVIEW: no authoritative ERP, signed-contract or
  // independent settlement adapters are connected yet. This deliberately
  // fails closed after authenticating and confirming the intake link.
  const evidenceReadiness=createDevPaymentEvidenceEventReadiness({sheets});
  const confirmationPreview=createDevPaymentConfirmationDryRun({
   authenticate:authenticatePartnerPayment,
   partnerSubjectIds:readPartnerSubjectIds(process.env),
   readLinkedPayments:()=>reviewService.list(),
   inspectEvidenceEvents:id=>evidenceReadiness.inspect(id)
  });
  handleDevPaymentConfirmationPreview=createDevPaymentConfirmationPreviewHttpHandler({
   inspect:args=>confirmationPreview.inspect(args),
   port:Number(process.env.PORT||8787)
  });
  // Separate DEV-only ERP/contract source inventory. An intake signature URL
  // is never elevated to signed/approved status or usable payment evidence.
  const erpContractReview=createDevErpContractReview({
   reviewService,
   erpMappingReader:createDevErpMappingReadiness({sheets}),
   intakeContractReader:createDevIntakeContractSourceReadiness({sheets})
  });
  handleDevErpContractReadiness=createDevErpContractHttpHandler({
   service:erpContractReview,authenticatePartnerPayment,
   partnerSubjectIds:readPartnerSubjectIds(process.env),
   port:Number(process.env.PORT||8787)
  });
 }
 const staffArrival=createStaffArrivalService({sheets,bookingRepository});
 let attendanceStore=null;
 if(firestoreEnabled){
  const {getFirestore}=require('firebase-admin/firestore');
  const firestoreApp=initializeApp({credential:applicationDefault(),projectId},'guardian-test-firestore-'+require('node:crypto').randomUUID());
  const db=getFirestore(firestoreApp,attendanceDatabase);
  assertCloudAttendanceClient(db);
  attendanceStore=createFirestoreAttendanceStore({db,projectId});
 }else if(attendancePersistEnabled)attendanceStore=createIsolatedAttendanceStore({sheets,spreadsheetId:TEST_SPREADSHEET_ID});
 const staffAttendance=createStaffAttendanceService({bookingRepository,store:attendanceStore});
 process.stdout.write('[staff-test] Attendance mode: '+(firestoreEnabled?'isolated Firestore transactions':attendancePersistEnabled?'isolated Sheets event log':'process-local simulation')+'\n');
 const handleStaffArrival=createStaffArrivalHttpHandler({authenticateStaff,staffArrival,staffAttendance,bookingRepository,writeEnabled:arrivalWriteEnabled,attendanceWriteBookingId});
 const handle=createGuardianBookingHttpHandler({authenticateGuardian,bookingRepository});
 const arrival=createArrivalRequestService({sheets,bookingRepository});
 async function handleArrival(req,res){
  const send=(status,body)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(body));};
  const match=/^\/api\/guardian\/bookings\/(RSV-[A-Z0-9-]{1,64})\/arrival-request$/.exec(new URL(req.url,'http://localhost').pathname);
  if(!match)return false;
  if(!['GET','PUT'].includes(req.method)){send(405,{error:'Method not allowed'});return true;}
  const bearer=/^Bearer ([^\s]+)$/.exec(req.headers.authorization||'');
  if(!bearer){send(401,{error:'Authentication required'});return true;}
  try{
   const principal=await authenticateGuardian(bearer[1]);
   if(!principal||principal.role!=='guardian'||!principal.customerId)throw Error('Access denied');
   if(req.method==='GET'){send(200,{request:await arrival.get(principal.customerId,match[1])});return true;}
   if(!arrivalWriteEnabled){send(503,{error:'Test write not enabled'});return true;}
   let raw='';
   for await(const chunk of req){raw+=chunk;if(raw.length>4096)throw Error('Payload too large');}
   const data=JSON.parse(raw);
   const result=await arrival.save(principal.customerId,match[1],data,data.expectedRevision);
   send(200,result);
  }catch(err){process.stderr.write('[guardian-test] ARRIVAL_REQUEST_FAILED\n');if(err.message==='Revision conflict'){send(409,{error:'Revision conflict'});}else{send(403,{error:'Access denied or request rejected'});}}
  return true;
 }
 const port=Number(process.env.PORT||8787);
 if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid local port');
 http.createServer((req,res)=>{
  const requestPath=new URL(req.url,'http://localhost').pathname;
  if(requestPath==='/partner-payment-login'||requestPath==='/partner-payment-login-flow.mjs'||requestPath==='/api/dev/partner-payment/auth-check'){
   const localOrigins=['http://127.0.0.1:'+port,'http://localhost:'+port];
   const origin=req.headers.origin;
   if(origin&&!localOrigins.includes(origin)){res.writeHead(403,{'Cache-Control':'no-store'});res.end();return;}
   const acceptedOrigin=origin||localOrigins[1];
   res.setHeader('Access-Control-Allow-Origin',acceptedOrigin);res.setHeader('Vary','Origin');
   if(req.method==='OPTIONS'&&requestPath==='/api/dev/partner-payment/auth-check'){
    res.writeHead(204,{'Access-Control-Allow-Methods':'GET, OPTIONS','Access-Control-Allow-Headers':'Authorization','Access-Control-Max-Age':'300'});res.end();return;
   }
   if(requestPath==='/partner-payment-login'){
    if(req.method!=='GET'){res.writeHead(405,{'Cache-Control':'no-store'});res.end();return;}
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
     'Content-Security-Policy':"default-src 'none'; script-src 'self' 'unsafe-inline' https://www.gstatic.com; connect-src 'self' https://*.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"});
    fs.createReadStream(path.join(__dirname,'partner-payment-dev-login.html')).pipe(res);return;
   }
   if(requestPath==='/partner-payment-login-flow.mjs'){
    if(req.method!=='GET'){res.writeHead(405,{'Cache-Control':'no-store'});res.end();return;}
    res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
    fs.createReadStream(path.join(__dirname,'partner-payment-login-flow.mjs')).pipe(res);return;
   }
   void handlePartnerPaymentAuthCheck(req,res).catch(()=>{if(!res.headersSent)res.writeHead(500,{'Cache-Control':'no-store'});res.end();});return;
  }
  // Serve only this fixed, non-sensitive DEV read-only probe module.
  // It is not an API writer and contains no Firebase or Tally credentials.
  if(requestPath==='/dev/intake-link-readonly-probe.mjs'){
   if(!handleDevPaymentReview){res.writeHead(404,{'Cache-Control':'no-store'});res.end();return;}
   const allowedHosts=['localhost:'+port,'127.0.0.1:'+port];
   if(!allowedHosts.includes(req.headers.host)||req.method!=='GET'){
    res.writeHead(req.method==='GET'?403:405,{'Cache-Control':'no-store'});res.end();return;
   }
   res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8',
    'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
   fs.createReadStream(path.join(__dirname,'dev-intake-link-readonly-probe.mjs')).pipe(res);
   return;
  }
  if(requestPath==='/dev/payment-review'){
   if(!handleDevPaymentReview){res.writeHead(404,{'Cache-Control':'no-store'});res.end();return;}
   const expectedHosts=['localhost:'+port,'127.0.0.1:'+port];
   if(!expectedHosts.includes(req.headers.host)||req.method!=='GET'){
    res.writeHead(req.method==='GET'?403:405,{'Cache-Control':'no-store'});res.end();return;
   }
   res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store',
    'X-Content-Type-Options':'nosniff',
    'Content-Security-Policy':"default-src 'none'; script-src 'self' 'unsafe-inline' https://www.gstatic.com; connect-src 'self' https://*.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'"});
   fs.createReadStream(path.join(__dirname,'dev-payment-review.html')).pipe(res);return;
  }
  if(requestPath==='/api/dev/payment-review/list'){
   if(!handleDevPaymentReview){res.writeHead(404,{'Cache-Control':'no-store'});res.end();return;}
   void handleDevPaymentReview(req,res).catch(()=>{
    if(!res.headersSent)res.writeHead(503,{'Cache-Control':'no-store'});
    if(!res.writableEnded)res.end();
   });return;
  }
  if(requestPath==='/api/dev/payment-confirmation/preview'){
   if(!handleDevPaymentConfirmationPreview){res.writeHead(404,{'Cache-Control':'no-store'});res.end();return;}
   void handleDevPaymentConfirmationPreview(req,res).catch(()=>{
    if(!res.headersSent)res.writeHead(503,{'Cache-Control':'no-store'});
    if(!res.writableEnded)res.end();
   });return;
  }
  if(requestPath==='/api/dev/erp-contract/readiness'){
   if(!handleDevErpContractReadiness){res.writeHead(404,{'Cache-Control':'no-store'});res.end();return;}
   void handleDevErpContractReadiness(req,res).catch(()=>{
    if(!res.headersSent)res.writeHead(503,{'Cache-Control':'no-store'});
    if(!res.writableEnded)res.end();
   });return;
  }
  if(['/dev/intake-links/issue','/dev/intake-links/inspect'].includes(requestPath)){
   if(!handleDevIntakeLink){res.writeHead(404,{'Cache-Control':'no-store'});res.end();return;}
   void handleDevIntakeLink(req,res).catch(()=>{if(!res.headersSent)res.writeHead(503,{'Cache-Control':'no-store'});res.end();});return;
  }
  if(req.method==='GET'&&req.url==='/staff-20-simulation'){
   res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'"});
   fs.createReadStream(path.join(__dirname,'staff-20-simulation.html')).pipe(res);return;
  }
  if(req.method==='GET'&&req.url==='/staff-local-test'){
   res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; script-src 'self' 'unsafe-inline' https://www.gstatic.com; connect-src 'self' https://*.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com; style-src 'unsafe-inline'; frame-ancestors 'none'"});
   fs.createReadStream(path.join(__dirname,'staff-local-test.html')).pipe(res);return;
  }
  if(req.method==='GET'&&(req.url==='/local-test'||req.url==='/local-test?')){
   res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; script-src 'self' 'unsafe-inline' https://www.gstatic.com; connect-src 'self' https://*.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"});
   fs.createReadStream(path.join(__dirname,'local-test.html')).pipe(res);return;
  }
  if(req.method==='OPTIONS'&&req.headers.origin==='https://mungtheland-guardian-test.web.app'){
   res.writeHead(204,{'Access-Control-Allow-Origin':'https://mungtheland-guardian-test.web.app','Access-Control-Allow-Methods':'GET, OPTIONS','Access-Control-Allow-Headers':'Authorization','Access-Control-Max-Age':'600','Vary':'Origin'});res.end();return;
  }
  res.setHeader('Access-Control-Allow-Origin','https://mungtheland-guardian-test.web.app');
  res.setHeader('Vary','Origin');
  // Browsers send Origin on same-origin PUT requests. Accept only this loopback origin
  // or the explicitly allowed test Hosting origin; do not allow arbitrary origins.
  const localOrigin='http://127.0.0.1:'+port;
  if(req.headers.origin&&req.headers.origin!==localOrigin&&req.headers.origin!=='https://mungtheland-guardian-test.web.app'){
   res.writeHead(403);res.end();return;
  }
  if(new URL(req.url,'http://localhost').pathname==='/api/staff/bookings'||/^\/api\/staff\/bookings\/RSV-[A-Z0-9-]{1,64}\/(?:arrival-request(?:\/acknowledge)?|attendance(?:\/(?:check-in|check-out))?)(?:\?|$)/.test(req.url)){
   void handleStaffArrival(req,res).catch(()=>{if(!res.headersSent)res.writeHead(500);res.end();});return;
  }
  if(/^\/api\/guardian\/bookings\/RSV-[A-Z0-9-]{1,64}\/arrival-request(?:\?|$)/.test(req.url)){
   void handleArrival(req,res).catch(()=>{if(!res.headersSent)res.writeHead(500);res.end();});return;
  }
  void handle(req,res).catch(()=>{if(!res.headersSent){res.writeHead(500,{'Cache-Control':'no-store'});}res.end();});
 }).listen(port,'127.0.0.1',()=>{process.stdout.write('Isolated guardian API listening on 127.0.0.1:'+port+'\n');process.stdout.write('Partner development login: http://localhost:'+port+'/partner-payment-login\n');});
}
if(require.main===module)main().catch(err=>{
 const code=isSafeFirebaseAdminCredentialErrorCode(err?.code)?err.code:'LOCAL_API_STARTUP_FAILED';
 process.stderr.write('Local API startup failed: '+code+'\n');process.exitCode=1;
});
module.exports={main,readTestServerSettings,assertCloudAttendanceClient};
