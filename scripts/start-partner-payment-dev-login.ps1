[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function ConvertFrom-SecureInput([Security.SecureString]$Value) {
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($Value)
    try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
}

$projectId = 'mungtheland-guardian-test'
$root = Split-Path -Parent $PSScriptRoot
$serverPath = Join-Path $root 'guardian-auth-server/partner-payment-dev-server.js'
$previousAllowlist = [Environment]::GetEnvironmentVariable('MD_PAYMENT_PARTNER_SUBJECT_IDS', 'Process')
$previousGoogleProject = [Environment]::GetEnvironmentVariable('GOOGLE_CLOUD_PROJECT', 'Process')
$previousGcloudProject = [Environment]::GetEnvironmentVariable('GCLOUD_PROJECT', 'Process')
$uidASecure = $null
$uidBSecure = $null
$uidA = $null
$uidB = $null
$allowlistJson = $null
$exitCode = 0

try {
    if (-not (Test-Path -LiteralPath $serverPath -PathType Leaf)) { throw 'Development server file is unavailable.' }
    if ($previousGoogleProject -and $previousGoogleProject -cne $projectId) { throw 'Google Cloud project environment conflicts with the test project.' }
    if ($previousGcloudProject -and $previousGcloudProject -cne $projectId) { throw 'Google Cloud project environment conflicts with the test project.' }

    $uidASecure = Read-Host '공동사업자 A Firebase UID를 입력하세요 (입력 문자는 표시되지 않습니다)' -AsSecureString
    $uidBSecure = Read-Host '공동사업자 B Firebase UID를 입력하세요 (입력 문자는 표시되지 않습니다)' -AsSecureString
    $uidA = ConvertFrom-SecureInput $uidASecure
    $uidB = ConvertFrom-SecureInput $uidBSecure
    $uidPattern = '^[A-Za-z0-9._:-]{1,160}$'
    if ($uidA -cnotmatch $uidPattern -or $uidB -cnotmatch $uidPattern -or $uidA -ceq $uidB) {
        throw 'Two distinct, valid Firebase subject IDs are required.'
    }

    $allowlistJson = ConvertTo-Json -InputObject @($uidA, $uidB) -Compress
    $env:MD_PAYMENT_PARTNER_SUBJECT_IDS = $allowlistJson
    $env:GOOGLE_CLOUD_PROJECT = $projectId
    Write-Host '공동사업자 UID는 현재 PowerShell 프로세스와 개발 서버 자식 프로세스에만 설정됩니다. 저장소 파일에는 기록하지 않습니다.'
    Write-Host '개발 서버를 시작합니다. 종료하려면 Ctrl+C를 누르세요.'
    & node $serverPath
    if ($LASTEXITCODE -ne 0) { throw 'Development server exited with an error.' }
}
catch {
    Write-Warning '개발 로그인 준비를 시작하지 못했습니다. 프로젝트 설정과 로컬 Firebase Admin 인증을 확인하세요. UID 값은 출력하지 않았습니다.'
    $exitCode = 1
}
finally {
    if ($uidASecure) { $uidASecure.Dispose() }
    if ($uidBSecure) { $uidBSecure.Dispose() }
    $uidA = $null; $uidB = $null; $allowlistJson = $null
    [Environment]::SetEnvironmentVariable('MD_PAYMENT_PARTNER_SUBJECT_IDS', $previousAllowlist, 'Process')
    [Environment]::SetEnvironmentVariable('GOOGLE_CLOUD_PROJECT', $previousGoogleProject, 'Process')
    [Environment]::SetEnvironmentVariable('GCLOUD_PROJECT', $previousGcloudProject, 'Process')
}
if ($exitCode -ne 0) { exit $exitCode }
