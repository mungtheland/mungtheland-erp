# 멍더랜드 개발 서버 인증·연결 API 읽기 전용 점검 (2026-12-01)

대상: `guardian-auth-server`, `feature/dev-contract-archive-design`. **운영용 Tally PRzER1/운영 ERP 금지. 신규비용 0원.**

## 검증 범위

2026-12-01 사용자 Windows PC에서 **45 tests / 45 pass / 0 fail**: 합성 입소 토큰 발급, 결제서 연결 감사, 공동사업자 검토, 정산 불명 시 결제/이용권 발급 차단.

이 45건은 **합성 데이터로 실행한 로컬 단위·통합 테스트**로, 개발 서버 실제 Firebase 인증 또는 Tally 신규 제출은 아직 입증하지 않는다.

기존 `dev-intake-link-smoke.js`는 임의로 만든 DEV-SMOKE-* ID로 `/dev/intake-links/issue`를 실행했으나 현재 실제 개발 서버는 `시트1` 제출 ID의 유일한 존재를 요구하므로 테스트가 실패할 수 있고 실제 토큰 저장소 쓰기까지 유발할 수 있었다. **해당 스크립트를 발급 없는 비인증·실패경로 검사로 교체했다.**

### 이번 구현

- `dev-intake-link-readonly-probe.mjs`: Firebase 공동사업자 ID 토큰으로 기존 `GET /api/dev/partner-payment/auth-check` 확인. 인증 통과 시 256-bit 임시 난수 토큰을 `POST /dev/intake-links/inspect`에만 보내 **미확인 토큰 조회가 거부되는지** 확인. 토큰 발급 `issue` 경로는 절대 호출하지 않음.
- `/dev/payment-review`: 공동사업자 로그인 후 **'인증·연결 API 점검'** 버튼 추가. Firebase ID 토큰을 화면·콘솔·파일·GitHub에 출력하지 않음. 결과가 PASS여도 실제 계약·결제·이용권 발급 권한은 0.
- `local-server.js`: `dev-intake-link-readonly-probe.mjs`만 고정 루프백 DEV 자산 경로로 제공. `GET`만 허용, 토큰/개인정보 포함하지 않음.
- `dev-intake-link-smoke.js`: 인증 없는 GET/POST 차단, 잘못된 Firebase 토큰, 외부 Origin, GET 발급 요청 제한 총 **6개 HTTP 확인**. 보관소/Google Sheets/Tally/운영 ERP 쓰기 없음.
- 신규 단위 테스트 `dev-intake-link-readonly-probe.test.js` 9건 및 `dev-intake-link-smoke.test.js` 2건. 현재 GitHub 코드 구문 검사 및 비식별 V8 모의 성공·실패 경로 PASS; 실제 사용자 PC 11개 테스트 미실행.

## 1. Windows에서 단위 테스트 (서버·Firebase 인증 불필요)

```powershell
cd "$HOME\mungtheland-contract-check"
if (git status --porcelain) { throw 'Git 변경 파일이 있어 중단합니다.' }
git fetch origin feature/dev-contract-archive-design
git switch --detach origin/feature/dev-contract-archive-design
cd .\guardian-auth-server
node --test .\dev-intake-link-readonly-probe.test.js .\dev-intake-link-smoke.test.js
if ($LASTEXITCODE -ne 0) { throw '인증·읽기 전용 진단 단위 테스트 실패' }
```

## 2. 기존 개발 서버 재시작

개발용 서버가 실행 중이면 기존 터미널에서 Ctrl+C로 중지. 위 브랜치의 `guardian-auth-server` 디렉터리에서 기존 노트북 런처를 사용:

```powershell
node .\mungtheland-start-laptop-dev.js
```

이 런처는 Windows, `GOOGLE_CLOUD_PROJECT=mungtheland-guardian-test`, 기존 Firebase ADC 및 **이메일 확인된 공동사업자 2명+테스트 보호자 1명**을 요구한다. 선택한 계정과 DEV 디렉터리를 자식 서버에 전달한다. 사용자가 이 단계에서 새 서버 계정을 만들거나 실제 고객 자료를 입력할 필요 없음.

주의: 런처가 `%LOCALAPPDATA%\Mungtheland\dev-intake-links-laptop` DEV 폴더를 새로 만들 수 있으므로 **이 폴더의 토큰 보관 결과와 기존 `$env:MD_DEV_INTAKE_LINK_DIRECTORY` 검사 결과를 동일한 보관소라고 가정하지 않는다**. 운영용 폴더 또는 실제 결제 자료와 병합하지 않는다.

## 3. 비인증·차단 요청 확인 (다른 PowerShell 창, 토큰 필요 없음)

```powershell
cd "$HOME\mungtheland-contract-check\guardian-auth-server"
node .\dev-intake-link-smoke.js
```

예상 종료 메시지: `DEV_INTAKE_LINK_READONLY_HTTP_SMOKE_PASS 6 checks; writes 0`. 개발 서버 미실행/인증 초기화 오류/API 비활성화라면 BLOCKED로 보아 중단한다.

## 4. 공동사업자 로그인 후 서버 Firebase 인증 점검 (브라우저)

1. `http://localhost:8787/partner-payment-login`에서 기존 공동사업자 테스트 계정으로 로그인한다.
2. `http://localhost:8787/dev/payment-review`로 이동한다.
3. **'인증·연결 API 점검'** 버튼을 누른다.
4. 기대 결과: **'인증 확인 · 알 수 없는 토큰 조회 차단 · 저장/결제/발급 0건'**. 예상과 다르면 다른 상태로 표시하며 자동 수정하지 않는다.

이 버튼은 실제 발급한 토큰이 아니라 무작위 **존재하지 않는 토큰**을 조회한다. 따라서 인증과 실패 차단 검증이지, 유효한 신입소 제출 ID에 대한 **실제 발급/보관/결제서 연동 성공 증명은 아니다**.

## 아직 하지 않은 실증 및 차단

- 새 DEV Tally 입소 신청 1건을 실제 제출하여 시트에 고유 ID가 생기는지, 서버가 그 ID만 허용하여 정확히 한 번 토큰 발급하는지, 결제서 Hidden field에 실전달되는지 **아직 미실행**.
- 2026-11-29 기존 테스트 계약을 2026-12-07 시행 계약으로 소급 승인하지 않는다.
- 정산 독립 증빙, 출처 HMAC, 당시 표시된 계약서 원본 보존, 실제 서명, ERP 승인·실이용권 발급은 차단.
- Firebase/Sheets/운영 Tally 자격증명을 채팅·로그·스크립트 인수·GitHub에 공유하지 않는다.


## 사용자 PC 실제 실행 결과 — 2026-12-01

- Windows Node 실행: `dev-intake-link-readonly-probe.test.js` + `dev-intake-link-smoke.test.js` **11 tests / 11 pass / 0 fail / 0 skipped** (228.9161ms).
- 이미 실행 중인 loopback DEV 서버의 `dev-intake-link-smoke.js`에서 **HTTP 차단 검사 6/6 PASS**, 종료 문구 `DEV_INTAKE_LINK_READONLY_HTTP_SMOKE_PASS 6 checks; writes 0` 확인.
- 실증된 것은 (1) Firebase ID 토큰이 없는 인증 확인 요청 401, (2) 인증 없는 토큰 조회 차단, (3) 잘못된 Firebase ID 토큰의 조회 차단, (4) 인증 없는 발급 요청 차단, (5) GET 발급 요청 거부, (6) 외부 Origin 조회 거부.
- 이 요청들은 **정상 공동사업자 Firebase ID 토큰을 사용하지 않았음**. 따라서 정상 로그인 계정 인증 통과 및 `inspect` unknown-token 차단까지 포함한 브라우저 버튼 검사는 **아직 미확인**.
- 결제 승인·이용권 발급·Tally 운영 양식 변경 또는 실제 토큰 발급 **0건**. 로컬 합성 이전 테스트 45/45 PASS와는 별개의 이번 인증 실패 경로 11+6 검증.

### 다음 실제 인증 확인

1. 개발 서버가 켜진 PC에서 `http://localhost:8787/partner-payment-login` 접속, 기존 Firebase 공동사업자 TEST 계정으로 로그인.
2. `http://localhost:8787/dev/payment-review`에서 `인증·연결 API 점검` 버튼을 누른다.
3. PASS 문구 `인증 확인 · 알 수 없는 토큰 조회 차단 · 저장/결제/발급 0건`을 확인한다. 그렇지 않으면 화면에 표시된 **고정 진단 reason 코드만** 공유한다. Firebase ID 토큰·UID·이메일·고객 ID는 채팅에 전송하지 않는다.
4. 이 PASS도 실제 Tally 신규 제출/Hidden field 및 실제 계약 원본·정산 확인/이용권 발급의 성공을 뜻하지 않음.


## 2026-12-01 공동사업자 실제 인증·연결 API 점검 PASS

사용자가 공동사업자 개발용 결제 검토 화면에서 `인증·연결 API 점검` 버튼을 직접 클릭한 스크린샷 결과:

> 인증 확인 · 알 수 없는 토큰 조회 차단 · 저장/결제/발급 0건

- 이는 실제 **공동사업자 Firebase ID 토큰 인증 검사 GET**이 200으로 통과하고, 서버가 임시 무작위 미등록 토큰 `POST /dev/intake-links/inspect`를 403 `LINK_TOKEN_UNVERIFIED`로 거부했음을 UI 검증 로직이 판정한 결과다.
- 일회성 확인용 난수는 **발급/저장/결제/정기권 발급 없이** 조회용으로만 사용. 운영용 Tally `PRzER1` 및 운영 ERP 접근·변경 0.
- 사용자 Windows에서 이전 11/11 단위 테스트와 실제 DEV HTTP 비인증 차단 검사 6/6 PASS 이후 진행한 **실제 공동사업자 인증 확인**이다.
- 주의: PASS는 실제 DEV Tally 신규 입소 제출, 서버 토큰 실제 발급, 결제서 Hidden field 전달, 서명 당시 계약 원본 증거의 적격성, 입금 검증, 이용권 발급의 실증은 아니다.

### 이후 신규 제출 검증 절차와 보류 조건

1. DEV 입소 `OQGrdk`에 TEST 전용 자료를 제출할 때는 **2026-12-07 전 제출분은 법적 계약 유효 증거로 사용하지 않음**을 명시. 운영용 신청서 `PRzER1` 절대 수정하지 않음.
2. 새 제출 ID가 **실제 DEV Sheets `시트1`에 정확히 한 번** 존재해야만 기존 인증된 서버 `/dev/intake-links/issue`에서 새 토큰을 발급할 수 있다. 이름·전화번호로 제출 ID를 역매핑하지 않음.
3. 새 토큰을 DEV 결제서 `VpJWxM`의 Hidden field `intakeLinkToken`에 전달한 뒤, 새 결제 TEST 제출이 해당 입소 ID로 1:1 연결되는지 검증. 토큰·응답 ID·서명 URL·개인정보는 공개 로그/GitHub/채팅에 게시하지 않음.
4. 최초 발급·보관 파일의 무결성, 발급 충돌·중복 결제 제출, 직원 검토 및 기존 정산 실패 차단 상태를 검증하되, 입금 승인·계약 확정·ERP 이용권 발급·운영 배포는 여전히 금지.
5. 신규 테스트에 시점상 계약 원문/서명 증거가 부족한 경우 기존 `NEEDS_REVIEW` 상태를 유지하고 테스트 결과와 법적 승인 상태를 별도로 기록.


## 2026-12-02 신규 DEV Tally 테스트 접수 준비

**실제 Google Sheets 사전 확인(읽기 전용, 사용자 데이터 출력 없음)**

- `OQGrdk` 개발용 입소 신청이 연결된 고정 시트 `1E0HjSRuAkiX1MNJBCllhewOH1kJ8pxHRHbVpccBFHnk`, 탭 `시트1`, 53열임을 확인.
- `시트1!A1:C60`에서 제출 ID 12개, 고유 ID 12개, 날짜 2026-11-29의 제출 12건 확인. **2026-12-02 신규 제출은 0건**.
- 헤더 `시트1!A1:BA1`에서 보호자 연락처, 반려견 품종/생년월일/성별/체중/행동·건강 특성, 필수 계약 동의 5종, 선택 사진 홍보, PNG 서명, 서명자 성명 필드가 있음을 확인.
- 이 양식은 **사실대로 작성 및 서명**을 요구하므로 AI가 타인 성명·서명을 대신 생성하거나 임의로 고객 정보를 제출하지 않는다. 사용자가 직접 명시적인 테스트 표시 및 자신의 확인 아래 DEV에서 시험한다.
- 계약 시행일 2026-12-07 이전 제출은 유효한 계약으로 자동 승격 금지. 공개 운영용 `PRzER1`, 운영 ERP 무수정.

**실제 제출 후 확인할 최소 항목**

1. 기존 고정 DEV Sheets `시트1`에서 이전 12개 외 새로운 제출 ID 1건만 나타나며 중복이 없는지 **읽기 전용으로 확인**.
2. 새 제출 ID가 서버 인증을 거쳐 입소 신청서에 존재하는지 검증할 준비가 되기 전까지 **토큰 자동 발급하지 않음**.
3. 발급은 명시적으로 새로운 테스트 제출 1건을 대상으로 수행하고, 기존 제출 12건의 소급 계약 유효화 및 기존 누락 토큰 2건의 자동 복구를 금지.
4. 새 토큰과 DEV 결제서 `VpJWxM`의 `intakeLinkToken` 1:1 연결 확인 후에도 계약 원문·서명·정산·이용권 발급은 `NEEDS_REVIEW` 유지.

**현재 차단 사유:** 개발용 실제 Tally 신규 제출 0건. 무료/기존 인프라 외 유료 브라우저 자동화는 비용 0원 제한으로 실행하지 않음.
