# Issue #9 — 공동사업자 개발 로그인 실행 준비

## 범위

- 전용 서버는 `mungtheland-guardian-test`만 사용하고 `127.0.0.1`에 바인딩한다.
- Firebase Admin SDK와 Issue #8의 ID token 검증기를 재사용한다.
- 결제 preflight, 결제 저장, 이용권 발급 또는 Sheets 연결은 시작하지 않는다.
- `MD_PAYMENT_PARTNER_SUBJECT_IDS`는 공동사업자 두 UID를 JSON 배열로 받는다. 서버 실행 PowerShell 프로세스에만 설정하며 설정 파일이나 저장소에 기록하지 않는다.
- Firebase Admin 계정 조회는 토큰이 들어온 뒤 allowlist UID에 한해 `getUser`로 수행하고, 활성·이메일 인증 상태를 확인한다. allowlist 밖의 계정은 Auth 조회 전에 거절된다.

## 준비 확인

- `firebase-admin`이 `guardian-auth-server`에 설치되어 있다.
- Firebase Admin은 기존 Application Default Credentials provider를 사용하고 테스트 프로젝트 ID를 명시한다. 로컬 초기화 확인에서 ADC provider 생성 및 Auth 객체 생성은 성공했다. 토큰 발급, Google API 호출, 계정 조회는 수행하지 않았으므로 ADC의 실제 API 권한은 아직 검증되지 않았다.
- 저장소에 있는 이전 `local-server.js`는 보호자 테스트 UID/이메일과 Sheets 객체도 요구한다. 이 로그인 검증을 위해 그 서버를 실행하지 않는다. 전용 `partner-payment-dev-server.js`는 Sheets를 로드하지 않는다.
- 현재 환경에는 파트너 UID allowlist가 설정되어 있지 않으며 8790 포트를 사용하는 listener도 없다. 실제 공동사업자 UID 매핑 및 로그인을 확인하지 않았다.

## 로컬 실행 절차

저장소 루트에서 PowerShell을 열고 다음을 직접 실행한다.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/start-partner-payment-dev-login.ps1
```

스크립트는 공동사업자 A와 B의 Firebase UID를 각각 숨김 입력으로 받는다. 두 값은 정확히 두 개의 서로 다른 형식 검증된 UID여야 한다. 프로세스 환경변수 `MD_PAYMENT_PARTNER_SUBJECT_IDS`에만 잠시 설정되며, 실행 중 화면이나 로그에 값이 표시되지 않는다. Firebase 프로젝트 환경이 다른 프로젝트를 가리키면 시작을 중단한다. 종료 시 기존 프로세스 환경값을 복원한다. ADC, 사용자 인증 파일, 시스템 환경 변수, IAM은 변경하지 않는다.

서버 시작 후 사용할 주소는 `http://localhost:8790/partner-payment-login`이다. 서버는 foreground로 실행되며 종료할 때 `Ctrl+C`를 누른다. UID allowlist가 없거나 형식이 잘못되면 서버를 시작하지 않는다. ADC 파일이 있어도 실제 API 권한은 별도 로그인 확인 전까지 미검증이다.

## 사용자가 직접 수행할 검증

1. A 계정으로 로그인하고 인증 메일을 요청한 뒤 메일 링크를 직접 연다.
2. 화면에서 인증 상태 갱신 및 권한 확인을 누른다. 화면은 사용자 상태를 reload하고 이메일 인증이 확인된 경우에만 새 ID token을 강제 발급해 loopback auth-check에 전달한다.
3. 로그아웃 후 B 계정에서 반복한다.
4. 세 테스트 계정 중 하나로 로그인해 권한 거부 상태인지 확인한다.
5. 실제 계정 비밀번호, UID, 토큰은 터미널 인자, 로그, 보고서 또는 저장소 파일에 남기지 않는다.

이 작업 중 서버를 실행하지 않았고 로그인하거나 메일을 발송하지 않았다. 따라서 로그인 검증은 사용자 직접 실행 단계로 남아 있다. 실제 로그인 상태의 API 응답은 계정 설정과 이메일 인증 확인 후 별도 결과로 기록해야 한다.
