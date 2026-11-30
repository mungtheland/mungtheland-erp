# DEV intake link local verification - ASCII-only for Windows PowerShell 5.1
# Run from repository root:
# powershell -ExecutionPolicy Bypass -File .\guardian-auth-server\run-dev-intake-link-check.ps1
# No Firebase login, server startup, payment or pass issuance.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Push-Location $root
try {
  if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Node.js is required.' }
  Write-Host '[1/3] Node version'
  node --version
  if ($LASTEXITCODE -ne 0) { throw 'Node version check failed.' }

  Write-Host '[2/3] Syntax checks'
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
    if ($LASTEXITCODE -ne 0) { throw "Syntax check failed: $file" }
  }

  Write-Host '[3/3] DEV integration tests'
  $tests = @(
    'tally-payment-intake-link-token.test.js',
    'tally-payment-intake-token-crypto.test.js',
    'tally-payment-intake-unique-store.test.js',
    'tally-payment-intake-link-runtime.test.js',
    'tally-payment-intake-link-http.test.js',
    'tally-payment-intake-link-node-route.test.js'
  )
  & node --test @tests
  if ($LASTEXITCODE -ne 0) { throw 'Tests failed. See output above.' }
  Write-Host 'PASS: DEV syntax and integration tests'
  Write-Host 'Firebase authentication and live server execution are not covered.'
} finally {
  Pop-Location
}
