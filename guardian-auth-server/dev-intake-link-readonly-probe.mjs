// DEV loopback-only read probe: co-owner Firebase auth + unknown token INSPECT.
// NEVER calls /dev/intake-links/issue, Google Sheets write, or pass/payment writer.
// Caller supplies browser Firebase ID token, fetch port and secure random token.
// Only fixed safe result codes leave this module; no token, ID, PII, URLs or errors.
const OPAQUE_43=/^[A-Za-z0-9_-]{43}$/;
const safe=(status,reason)=>Object.freeze({
 status,reason,environment:'DEV',readOnly:true,writes:0,
 tokenIssued:false,archiveCreated:false,contractSignedVerified:false,
 paymentEligible:false,passIssuable:false,productionFormUntouched:true
});
export async function runDevIntakeLinkReadOnlyProbe({
 idToken,request,createProbeToken
}={}){
 if(typeof idToken!=='string'||!idToken||
    typeof request!=='function'||typeof createProbeToken!=='function')
  return safe('NEEDS_REVIEW','DEV_PROBE_NOT_CONFIGURED');
 const headers={Authorization:'Bearer '+idToken};
 try{
  // Existing server endpoint already verifies active co-owner via Firebase.
  const auth=await request('/api/dev/partner-payment/auth-check',{
   method:'GET',headers,cache:'no-store'
  });
  if(auth?.status!==200)return safe('NEEDS_REVIEW','DEV_CO_OWNER_AUTH_NOT_VERIFIED');
  const authBody=await auth.json();
  if(authBody?.authenticated!==true||authBody?.paymentConfirmationAuthorized!==true)
   return safe('NEEDS_REVIEW','DEV_CO_OWNER_AUTH_RESPONSE_INVALID');
  // Probe token has 256 bits of randomness and is NEVER persisted. Its sole
  // purpose is to prove that an authenticated unknown-token lookup is denied.
  const probe=createProbeToken();
  if(typeof probe!=='string'||!OPAQUE_43.test(probe))
   return safe('NEEDS_REVIEW','DEV_RANDOM_PROBE_TOKEN_INVALID');
  const result=await request('/dev/intake-links/inspect',{
   method:'POST',headers:{...headers,'Content-Type':'application/json'},
   body:JSON.stringify({token:probe}),cache:'no-store'
  });
  // 403 means an active owner authenticated, but the random token is unknown.
  // No issuance endpoint is involved. Success is intentionally a DENIAL.
  if(result?.status!==403)return safe('NEEDS_REVIEW','DEV_INSPECT_DENIAL_NOT_VERIFIED');
  const body=await result.json();
  if(body?.status!=='NEEDS_REVIEW'||body.reason!=='LINK_TOKEN_UNVERIFIED'||
     body.paymentEligible!==false||body.writes!==0)
   return safe('NEEDS_REVIEW','DEV_INSPECT_RESPONSE_INVALID');
  return safe('PASS','DEV_CO_OWNER_AUTH_AND_UNKNOWN_TOKEN_DENIAL_VERIFIED');
 }catch(_){
  return safe('NEEDS_REVIEW','DEV_READONLY_PROBE_UNAVAILABLE');
 }
}
