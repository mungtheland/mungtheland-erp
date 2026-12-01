# 멍더랜드 DEV 입소·결제 연결 실데이터 점검 (2026-11-30)

## 검증한 실제 개발용 시트
- 입소 신청 Tally 응답: `1E0HjSRuAkiX1MNJBCllhewOH1kJ8pxHRHbVpccBFHnk` / `시트1` (53열)
- 결제 Tally 응답: `1bnBBzAEOKxk_YnSKKMpCL5iBYLT9-I8Op51N8W37Z2k` / `DEV_결제서_응답` (26열)
- 결제 ID 연결검토: 같은 파일 / `DEV_ID_연결검토` (9열)
- 통합접수대장: `1KJ3p5G7bGfUex6zMpmMKl5pShHBZ3Rh7p0nYWTHTiM8` / `통합접수대장` (18열, 데이터 5건)

## 실제 확인된 차단 원인
1. 입소 신청과 결제서는 서로 다른 Tally 제출이므로 제출 ID를 동일하다고 가정하면 안 됨.
2. 결제서 26개 열에는 입소 신청 제출 ID를 명시적으로 전달하는 열이 없음.
3. ID 연결검토 시트의 결제 제출 `xVG4R95`에는 applicationId/contractId가 없음.
4. 통합접수대장 5건의 접수키/상품신청 ID/입소계약 ID에서 `xVG4R95` 정확 일치 0건.
5. 보호자 이름·전화번호·반려견 이름은 후보 조회에만 사용 가능. 신뢰된 자동 매핑 불가.

## 구현 순서
1. 입소 신청 시 서버가 생성·보관하는 고유한 신청 연결 토큰을 발급한다. 토큰은 개인정보를 포함하지 않는 불투명한 값으로 하며, 해당 입소 제출 ID와 서버 측에서 1:1 매핑한다.
2. 결제서 진입 시 해당 토큰을 숨김 필드로 전달하거나 직원이 서버에서 선택·확인한 신청을 결제 요청에 연결한다. 브라우저에서 보낸 토큰만으로 승인하지 않는다.
3. 인증된 공동사업자/직원이 실제 신청 상태(APPROVED)와 계약 서명 상태(SIGNED)를 확인하고 서버에 검증 이력을 기록한다. 기존 `후보 연결`이나 `직원확인완료` 텍스트만으로 승인하지 않는다.
4. 검증된 매핑의 paymentSubmissionId, intakeSubmissionId, applicationId, contractId를 조회 모듈에 공급한다. 중복·변경·취소·불일치 시 NEEDS_REVIEW.
5. 개발 전용 통합 테스트와 실제 인증된 조회 테스트를 완료한 뒤에만 별도 CAS 승인 단계를 검토한다.

## 안전 상태
- 실제 결제 승인: 수행하지 않음
- 이용권 발급: 수행하지 않음
- 운영 시트 변경: 수행하지 않음
- 현재 결제 제출 `xVG4R95`: NEEDS_REVIEW 유지


## 2026-12-01 실제 DEV 결제 시트 최신화 확인 (읽기 전용)

- 연결된 멍더랜드 Google Sheets 계정으로 개발용 결제 스프레드시트 메타데이터 직접 조회.
- `DEV_결제서_응답` 현재 **27열**, `A1:AA1` 헤더 확인. `D1=intakeLinkToken` 존재. 이전 2026-11-30 문서에 표시된 **26열은 구버전 정보**.
- 개발용 결제 응답 `A2:A25`에서 **결제 제출 ID 4건, 서로 고유 4건** 발견.
- 같은 범위 `D2:D25`에서 **연결 토큰 3건, 서로 고유 3건**, 모두 기존 `dev-payment-link-audit.js`가 허용하는 토큰 형식 `/^[A-Za-z0-9_-]{22,128}$/`에 부합.
- **이 결과는 '토큰 열과 값의 형식'만 확인**: 실제 토큰 발급 저장소의 매핑 상태·원본 입소 Submission ID·계약 체결·정산 독립 검증과는 다름. 4건 중 1건은 연결 토큰이 없으므로 자동 매칭 금지.
- 원본 결제 제출 ID, 연결 토큰, 이름, 전화번호, 고객 데이터는 결과/코드/로그에 기록하지 않았음. 원본 시트 및 운영 시트 쓰기 0.

### 개발용 코드 안전성 개선

- `guardian-auth-server/dev-payment-link-audit.js`의 기존 CLI는 결제/입소 제출 ID를 그대로 stdout에 출력했음. 이번에 `summarizeDevPaymentLinkAudit`를 추가해 reason 별 건수와 전체 건수만 표시하고 **제출 ID 및 토큰을 출력하지 않도록 변경**.
- `auditDevPaymentRows()`의 내부 반환 자료는 유지하여 기존 코드 호출 계약을 깨지 않되 CLI는 요약만 출력. 데이터가 승인 가능하다고 판단하지 않으며 항상 `paymentEligible:false`, `passIssuable:false`, `writes:0`.
- 회귀 합성 테스트 2건 추가. 사용자 PC에서 기존 10개 + 신규 2개 **총 12개** 실행 필요.
- 실제 저장소 토큰 매핑이 확인될 때까지 자동 결제 승인·이용권 발급은 차단.

로컬 합성 테스트:

```powershell
cd "$HOME\mungtheland-contract-check"
if (git status --porcelain) { throw 'Git 변경 파일이 있어 중단합니다.' }
git fetch origin feature/dev-contract-archive-design
git switch --detach origin/feature/dev-contract-archive-design
cd .\guardian-auth-server
node --test .\dev-payment-link-audit.test.js .\dev-contract-synthetic-local-archive.test.js .\dev-contract-to-erp-critical-path-synthetic.test.js
```


### 2026-12-01 추가 LIVE DEV 이벤트/ERP 검토 시트 읽기

- 연결된 멍더랜드 Google Sheets에서 고정 DEV 스프레드시트 `1bnBBzAEOKxk_YnSKKMpCL5iBYLT9-I8Op51N8W37Z2k`의 두 개 탭을 읽기 전용으로 재조회.
- `DEV_결제증빙_이벤트!A1:U20`: 헤더 21열, **데이터 행 0건**.
- `DEV_ID_연결검토!A1:I20`: 헤더 9열, **데이터 행 1건**. 본 조회는 매핑 상태별 세부 승인/서명 조건이나 해당 행의 개인정보를 출력하지 않음.
- 과거 검증: `DEV_결제서_응답!A2:A25` 결제 제출 ID 4개, `D2:D25` 연결 토큰 3개(형식 유효), 나머지 1개는 토큰 없음. 형식 일치만으로 서버 발급·계약·정산 인증 불가.
- **실제 정산 확인 이벤트가 없으므로 결제 승인/이용권 발급/운영 배포는 계속 BLOCKED.**

#### PC에서 기존 서버 보관 토큰을 확인하는 다음 검증 (읽기 전용)

- `guardian-auth-server/dev-payment-link-audit.js`는 고정 DEV 결제·입소 시트에서 읽기 전용 Google Sheets OAuth로 `A1:D1000`, `A1:A1000` 조회하고, 개발용 로컬 `MD_DEV_INTAKE_LINK_DIRECTORY`의 서버 발급 토큰 예약을 해시 파일명으로 확인.
- CLI는 최근 수정되어 제출 ID·이름·전화번호·실제 토큰이 아닌 **사유별 건수만** stdout 출력. 토큰 저장소 디렉터리가 없거나 Google ADC가 없으면 fail-closed.
- PowerShell에서 비밀값을 대화에 복사할 필요 없음:
```powershell
cd "$HOME\mungtheland-contract-check"
if (git status --porcelain) { throw '변경 파일이 있어 중단합니다.' }
git fetch origin feature/dev-contract-archive-design
git switch --detach origin/feature/dev-contract-archive-design
cd .\guardian-auth-server
if (-not $env:MD_DEV_INTAKE_LINK_DIRECTORY -or
    -not (Test-Path -LiteralPath $env:MD_DEV_INTAKE_LINK_DIRECTORY -PathType Container)) {
  throw 'BLOCKED: 개발용 토큰 보관 폴더가 설정되지 않았거나 존재하지 않습니다.'
}
$env:GOOGLE_CLOUD_PROJECT = 'mungtheland-guardian-test'
node .\dev-payment-link-audit.js
```
- `VERIFIED_DEV_LINK`의 개수는 발급 토큰과 시트 입소 ID의 *서버 보관 참조*에 대한 검증이며 **계약 효력/입금/실제 발급 적격이 아님**.
