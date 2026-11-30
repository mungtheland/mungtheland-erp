# 멍더랜드 DEV 연결 검증 (Windows PowerShell)
# 실행: powershell -ExecutionPolicy Bypass -File .\guardian-auth-server\run-dev-intake-link-check.ps1
# 로컬 코드/테스트만 실행합니다. 서버 실행, Firebase 로그인, 결제, 발급은 수행하지 않습니다.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Push-Location $root
try {
  if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Node.js 22 설치가 필요합니다.' }
  Write-Host '[1/3] Node 버전'
  node --version
  if ($LASTEXITCODE -ne 0) { throw 'Node 실행 실패' }

  Write-Host '[2/3] 개발 API 및 서버 문법 검사'
  $syntaxFiles = @(
    'local-server.js',
    'tally-payment-intake-link-token.js',
    'tally-payment-intake-token-crypto.js',
    'tally-payment-intake-unique-store.js',
    'tally-payment-intake-link-runtime.js',
    'tally-payment-intake-link-http.js',
    'tally-payment-intake-link-node-route.js',
    'dev-intake-link-smoke.js'
  )
  foreach ($file in $syntaxFiles) {
    node --check $file
    if ($LASTEXITCODE -ne 0) { throw "문법 검사 실패: $file" }
  }

  Write-Host '[3/3] 파일 저장소/중복 방지/API 통합 테스트'
  $tests = @(
    'tally-payment-intake-link-token.test.js',
    'tally-payment-intake-token-crypto.test.js',
    'tally-payment-intake-unique-store.test.js',
    'tally-payment-intake-link-runtime.test.js',
    'tally-payment-intake-link-http.test.js',
    'tally-payment-intake-link-node-route.test.js'
  )
  & node --test @tests
  if ($LASTEXITCODE -ne 0) { throw '테스트 실패: 출력된 실패 항목을 확인하세요.' }
  Write-Host 'PASS: 개발 API 문법 및 로컬 통합 테스트'
  Write-Host '실제 Firebase 인증/서버 실행 테스트는 별도입니다.'
} finally {
  Pop-Location
}
