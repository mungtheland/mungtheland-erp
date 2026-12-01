'use strict';
/**
 * Mungtheland DEV laptop launcher.
 * Read-only Firebase Auth account lookup, interactive local role selection,
 * in-process environment configuration and loopback-only DEV server launch.
 * Never writes Firebase/Sheets, stores tokens or exposes credentials.
 */
const path = require('node:path');
const fs = require('node:fs/promises');
const { spawn } = require('node:child_process');
const { createRequire } = require('node:module');
const { createInterface } = require('node:readline/promises');
const { stdin, stdout } = require('node:process');
const PROJECT = 'mungtheland-guardian-test';
const ID = /^[A-Za-z0-9._:-]{1,160}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function eligible(user) {
  return !!user && ID.test(user.uid || '') && EMAIL.test(user.email || '') &&
    user.emailVerified === true && user.disabled !== true;
}
function buildDevEnv(base, guardian, owners, privateDir) {
  if (!eligible(guardian) || !Array.isArray(owners) || owners.length !== 2 ||
      owners.some(u => !eligible(u)) ||
      new Set([guardian.uid, owners[0].uid, owners[1].uid]).size !== 3 ||
      typeof privateDir !== 'string' || !path.isAbsolute(privateDir)) {
    throw new Error('DEV_ACCOUNT_SELECTION_INVALID');
  }
  // Scope credentials to this child process. Disable every optional write mode.
  return {
    ...base,
    GOOGLE_CLOUD_PROJECT: PROJECT,
    PORT: '8787',
    MD_TEST_GUARDIAN_UID: guardian.uid,
    MD_TEST_GUARDIAN_EMAIL: guardian.email,
    MD_PAYMENT_PARTNER_SUBJECT_IDS: JSON.stringify(owners.map(u => u.uid)),
    MD_DEV_INTAKE_LINK_ENABLED: 'enabled',
    MD_DEV_INTAKE_LINK_DIRECTORY: privateDir,
    MD_TEST_ARRIVAL_WRITE: 'disabled',
    MD_TEST_ATTENDANCE_PERSIST: 'disabled',
    MD_TEST_ATTENDANCE_FIRESTORE: 'disabled'
  };
}
async function chooseFromList(rl, users, label) {
  for (;;) {
    const answer = (await rl.question(label + ' 번호 (취소: q): ')).trim();
    if (answer.toLowerCase() === 'q') throw Error('USER_CANCELLED');
    const number = Number(answer);
    if (/^[1-9]\d*$/.test(answer) && Number.isSafeInteger(number) && number <= users.length)
      return users[number - 1];
    console.log('표시된 계정 번호만 입력하세요.');
  }
}
async function chooseByEmail(rl, firebaseAuth, label) {
  for (;;) {
    const email = (await rl.question(label + ' 이메일 (취소: q): ')).trim();
    if (email.toLowerCase() === 'q') throw Error('USER_CANCELLED');
    if (!EMAIL.test(email)) { console.log('이메일 형식을 확인하세요.'); continue; }
    try {
      const record = await firebaseAuth.getUserByEmail(email);
      if (!eligible(record)) { console.log('Firebase 테스트 계정이 비활성화됐거나 이메일 인증이 필요합니다.'); continue; }
      return record;
    } catch (e) {
      if (e?.code === 'auth/user-not-found') { console.log('해당 Firebase 테스트 계정을 찾을 수 없습니다.'); continue; }
      throw Error('FIREBASE_USER_LOOKUP_UNAVAILABLE');
    }
  }
}
async function main() {
  if (process.platform !== 'win32') throw Error('WINDOWS_LAPTOP_REQUIRED');
  if (!process.env.LOCALAPPDATA) throw Error('LOCALAPPDATA_REQUIRED');
  const directory = path.join(process.env.LOCALAPPDATA, 'Mungtheland', 'dev-intake-links-laptop');
  // Resolve dependencies from the existing server repository, not Downloads.
  const serverDir = process.env.MD_DEV_SERVER_DIR || process.cwd();
  const packageFile = path.join(serverDir, 'package.json');
  try { await fs.access(path.join(serverDir, 'local-server.js')); await fs.access(packageFile); }
  catch (_) { throw Error('RUN_FROM_GUARDIAN_AUTH_SERVER_DIRECTORY'); }
  const serverRequire = createRequire(packageFile);
  const { initializeApp, deleteApp } = serverRequire('firebase-admin/app');
  const { getAuth } = serverRequire('firebase-admin/auth');
  const { createFirebaseAdminImpersonatedCredential, TARGET_SERVICE_ACCOUNT } =
    serverRequire('./firebase-admin-impersonated-credential');
  const credential = await createFirebaseAdminImpersonatedCredential({ targetServiceAccount: TARGET_SERVICE_ACCOUNT });
  await credential.getAccessToken();
  const app = initializeApp({ credential, projectId: PROJECT }, 'mungtheland-laptop-dev-setup');
  const firebaseAuth = getAuth(app);
  const rl = createInterface({ input: stdin, output: stdout });
  let guardian, owners;
  try {
    console.log('[DEV] Firebase 테스트 프로젝트의 계정 정보만 조회합니다. 계정 변경은 하지 않습니다.');
    let users = null;
    try {
      const result = await firebaseAuth.listUsers(1000);
      if (result.pageToken) throw Error('TOO_MANY_TEST_USERS');
      users = result.users.filter(eligible).sort((a, b) => a.email.localeCompare(b.email));
    } catch (_) {
      console.log('[DEV] 계정 목록 권한이 없거나 조회할 수 없습니다. 이메일로 개별 조회하겠습니다.');
    }
    if (users && users.length >= 3) {
      console.log('\nFirebase 테스트 계정 (현재 노트북에만 표시):');
      users.forEach((user, i) => console.log('  ' + (i + 1) + '. ' + user.email));
      console.log('※ 공동사업자 두 계정과 테스트 보호자 한 계정을 구별해서 선택하세요.');
      const first = await chooseFromList(rl, users, '공동사업자 1');
      const second = await chooseFromList(rl, users, '공동사업자 2');
      guardian = await chooseFromList(rl, users, '테스트 보호자');
      owners = [first, second];
    } else {
      console.log('[DEV] Firebase 테스트 계정 이메일 3개를 입력하세요. 비밀번호나 UID 입력은 필요 없습니다.');
      const first = await chooseByEmail(rl, firebaseAuth, '공동사업자 1');
      const second = await chooseByEmail(rl, firebaseAuth, '공동사업자 2');
      guardian = await chooseByEmail(rl, firebaseAuth, '테스트 보호자');
      owners = [first, second];
    }
    if (new Set([guardian.uid, owners[0].uid, owners[1].uid]).size !== 3)
      throw Error('THREE_DISTINCT_TEST_ACCOUNTS_REQUIRED');
    console.log('[DEV] 검증된 3개 계정 선택 완료. UID는 출력하거나 파일에 저장하지 않습니다.');
  } finally {
    rl.close();
    await deleteApp(app);
  }
  // Fresh laptop-only DEV store; do NOT recreate or import old issuance records.
  await fs.mkdir(directory, { recursive: true, mode: 0o700 });
  const stat = await fs.lstat(directory);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw Error('PRIVATE_DEV_DIRECTORY_UNSAFE');
  const env = buildDevEnv(process.env, guardian, owners, directory);
  console.log('[DEV] 읽기 전용 Sheets + Firebase 공동사업자 로그인 활성화');
  console.log('[DEV] 결제승인 / 이용권 발급 / 출석변경 쓰기모드 비활성화');
  console.log('[DEV] 브라우저 주소: http://localhost:8787/partner-payment-login');
  console.log('[DEV] 종료: Ctrl+C');
  const child = spawn(process.execPath, [path.join(serverDir, 'local-server.js')], {
    cwd: serverDir, env, stdio: 'inherit', windowsHide: false
  });
  child.on('error', () => { console.error('DEV_SERVER_SPAWN_FAILED'); process.exitCode = 1; });
  child.on('exit', code => { if (Number.isInteger(code)) process.exitCode = code; });
}
if (require.main === module) main().catch(e => {
  const message = String(e?.message || 'DEV_LAPTOP_SETUP_FAILED');
  console.error('DEV_LAPTOP_SETUP_FAILED: ' + (/^[A-Z0-9_]+$/.test(message) ? message : 'CHECK_LOCAL_CONFIGURATION'));
  process.exitCode = 1;
});
module.exports = { eligible, buildDevEnv };
