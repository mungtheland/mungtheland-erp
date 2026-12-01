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


## 2026-12-01 실제 DEV 연결토큰 대조 4건 및 원인 세분화

사용자 Windows PC에서 `node .\dev-payment-link-audit.js`를 실행하여 인증된 개발용 Sheets(입소/결제)와 기존 로컬 서버 발급 토큰 스토어를 대조. 출력 내용은 ID/토큰 미포함 고정 사유별 집계:

- 응답 4건: `VERIFIED_DEV_LINK:1`, `TOKEN_UNVERIFIED:2`, `TOKEN_MISSING:1`; 결제 제출 중복·토큰 재사용·입소 중복/누락 검출은 0건.
- `VERIFIED_DEV_LINK` 1건은 서버 발급 토큰과 입소 신청 참조가 일치했다는 사실만 뜻하며, 계약 서명 유효성·실제 결제·이용권 발급 요건을 입증하지 않음.
- 기존 코드가 두 건의 서로 다른 원인을 모두 `TOKEN_UNVERIFIED`로 처리하고 있었으므로 **이 시점 실제 원인 세부 분류는 아직 미확인**.

새 코드는 기존 `status/reason` 불변, 금전/이용권/ERP 쓰기 0을 유지하며 `diagnostic` 값을 추가하여 다음 enum을 구분:

- `TOKEN_FORMAT_INVALID`, `STORE_DIRECTORY_INVALID`, `TOKEN_FILE_MISSING`, `TOKEN_FILE_UNREADABLE`, `TOKEN_FILE_NOT_REGULAR`, `TOKEN_FILE_INVALID`, `TOKEN_RECORD_INVALID`, `TOKEN_REVOKED`, `RESERVATION_FILE_MISSING`, `RESERVATION_FILE_UNREADABLE`, `RESERVATION_FILE_NOT_REGULAR`, `RESERVATION_FILE_INVALID`, `RESERVATION_RECORD_INVALID`, `INTAKE_SHEET_REFERENCE_MISSING_OR_DUPLICATE`, `UNSPECIFIED`.
- `summarizeDevPaymentLinkAudit()`의 새로운 `tokenFailureDiagnosticCounts`만 CLI JSON으로 출력. 서버 보관 토큰, 제출 ID, 실제 파일 경로·레코드·개인정보·오류 메시지는 출력하지 않음. 파일 종류는 읽기 전 `lstat`로 정규파일/심볼릭 링크 검사 및 8KB 상한.
- 기존 12개 감사 테스트에 신규 6개 추가하여 `dev-payment-link-audit.test.js`는 **총 18개 케이스**. 코드 및 테스트 구문 검사 PASS, V8 모의 저장소에서 2개 TOKEN_FILE_MISSING와 1개 TOKEN_MISSING 요약 정확도 확인. **실제 사용자 Windows Node 18개 테스트와 두 건 실제 세부원인 관찰은 아직 미확인**.
- 이전 로컬 합성 보관·결제 연결 테스트 사용자 실증 **25/25 PASS**는 변경 전 코드 기준이며, 새 소스 수정에 대한 통합 통과로 소급 표기하지 않음.

### 다음 사용자 PC 안전 실행 (같은 DEV 환경, 무쓰기)

```powershell
cd "$HOME\mungtheland-contract-check"
if (git status --porcelain) { throw '변경 파일이 있어 중단합니다.' }
git fetch origin feature/dev-contract-archive-design
git switch --detach origin/feature/dev-contract-archive-design
cd .\guardian-auth-server
node --test .\dev-payment-link-audit.test.js .\dev-contract-synthetic-local-archive.test.js .\dev-contract-to-erp-critical-path-synthetic.test.js
if ($LASTEXITCODE -ne 0) { throw '31개 통합 테스트 중 실패' }
if (-not $env:MD_DEV_INTAKE_LINK_DIRECTORY -or -not (Test-Path -LiteralPath $env:MD_DEV_INTAKE_LINK_DIRECTORY -PathType Container)) {
  throw 'BLOCKED: 기존 DEV 토큰 폴더가 없거나 설정되지 않음'
}
$env:GOOGLE_CLOUD_PROJECT = 'mungtheland-guardian-test'
node .\dev-payment-link-audit.js
```

확인 값은 `reasonCounts` 총 4건(기존 1/2/1 동일 기대)과 `tokenFailureDiagnosticCounts`의 2건 세부 분류. 변경된 기존 판정·계약·승인/발급 없음. 운영용 Tally `PRzER1` 및 운영 ERP 접근/수정 없음.

## 2026-12-01 TOKEN_FILE_MISSING 2건 실측 및 공동사업자 화면 반영

사용자의 Windows PowerShell DEV 테스트: 총 **31 PASS / 0 FAIL**. 연결된 Google Sheets와 기존 서버 토큰 보관소에 대한 실제 재감사:

- `responseCount:4`, `VERIFIED_DEV_LINK:1`, `TOKEN_UNVERIFIED:2`, `TOKEN_MISSING:1`.
- `tokenFailureDiagnosticCounts.TOKEN_FILE_MISSING:2`; 그 외 진단코드 0. 검사 중 자동복구/재발급/결제/발급/시트 변경은 **0건**.
- `TOKEN_FILE_MISSING`은 **현재 설정된 DEV 보관 폴더에 해당 토큰의 해시 파일이 없다는 뜻**. 최초 발급되지 않았음, 영구 삭제됐음, 다른 서버/보관 위치에 없음을 입증하지 않는다. 누락 파일을 이름·전화번호로 역매핑하거나 새 JSON으로 재생성하지 않는다.
- 토큰이 없는 이전 제출 1건도 직원 검토 유지. `VERIFIED_DEV_LINK` 1건은 입소 ID 참조 확인에 한정되며 계약·입금·이용권을 승인하지 않는다.

### 공동사업자 DEV 화면의 원인 표시 개선

- `guardian-auth-server/dev-payment-review-list.js`에 `linkDiagnostic` 추가. `TOKEN_UNVERIFIED` 및 `INTAKE_SUBMISSION_UNVERIFIED` 상태에서만 **고정 enum 코드**를 허용한다. 승인 상태, 제출 ID·토큰, 기존 `reason`은 변경하지 않는다.
- `guardian-auth-server/dev-payment-review.html`은 고정 진단명을 한국어로 표시. `TOKEN_FILE_MISSING` → '서버 발급 토큰 보관 파일 없음 · 자동복구 금지'. 읽기·검토 전용으로 자동 재연결·승인·발급 버튼을 만들지 않는다.
- `dev-payment-review-list.test.js` 4개 테스트 추가: 누락 토큰 고정 사유, 임의 문자열 비노출, 성공 연결 행의 가짜 진단 무시, HTML 표시 문구.
- 수정된 JS와 HTML 스크립트 **구문 PASS**. V8 모의 개발 검토 시뮬레이션에서 누락 코드 표시 및 비신뢰 문자열 무시 **2케이스 PASS**. 정확한 최종 15개 검토 화면 단위 테스트는 사용자의 Windows 실행 확인 전.

다음 로컬 무쓰기 검증:

```powershell
cd "$HOME\mungtheland-contract-check"
if (git status --porcelain) { throw 'Git 변경 파일이 있어 중단합니다.' }
git fetch origin feature/dev-contract-archive-design
git switch --detach origin/feature/dev-contract-archive-design
cd .\guardian-auth-server
node --test .\dev-payment-review-list.test.js .\dev-payment-link-audit.test.js
if ($LASTEXITCODE -ne 0) { throw '검토 화면/연결 진단 테스트 실패' }
```

이 명령은 합성 검토 15건 + 연결 감사 18건 = **총 33개 단위 테스트**를 실행하며, 실제 Tally/Sheets/토큰 보관소를 수정하지 않는다. 화면은 기존 DEV 웹 서버를 최신 브랜치 코드로 재시작한 뒤에만 변경된다.

후속 실운영 진입 조건: 2026-12-07 이후 새 입소 신청에 대해 서버 토큰 발급/보관 확인 → 새 결제서에서 토큰 1:1 연결 확인 → 실제 계약 원문·서명·출처 및 독립 입금 증빙 확보 → 권한·원자성 검증. 과거 4건의 미검증 계약과 결제는 자동 승격 금지.

## 2026-12-01 신규 DEV 입소 → 서버 토큰 → 결제서 → 공동사업자 검토 통합 경로

직전 사용자 Windows 결과: 검토 화면+연결 감사 **33개 중 33 PASS, 0 FAIL**. 실제 DEV 결제 4건 가운데 서버 발급 토큰 참조 검증 1, 토큰 파일 없음 2, 토큰 미기입 1. 예전 4건의 토큰은 자동 재생성하거나 고객 이름으로 역매핑하지 않는다.

신규 `guardian-auth-server/dev-intake-payment-critical-path-synthetic.test.js`는 기존 다음 모듈의 실제 함수를 동일한 합성 시나리오에서 호출한다:

- `tally-payment-intake-unique-store.js`: 로컬 한 번만 쓰는 개발용 토큰 보관소 (합성 폴더에만 기록)
- `dev-payment-link-audit.js`: 같은 서버 토큰과 DEV Google Sheets 합성 행을 해시 파일로 대조
- `dev-payment-review-list.js`: 2개 고정 DEV 시트 read-only 모의 API 결과로 공동사업자 검토 결과 생성 (토큰 및 전화번호 응답에 미포함)
- `dev-payment-confirmation-dry-run.js`: 형식상 입소 ID 연결 성공 시에도 실제 결제증빙 이벤트가 없으면 `DEV_SETTLEMENT_EVIDENCE_ABSENT`로 차단

신규 8개 테스트 시나리오:

1. 정상 합성 토큰 발급 → 결제서 연결 → 공동사업자 검토에서 `INTAKE_REFERENCE_FOUND` → 독립 결제증빙 없음으로 승인·발급 차단.
2. 서버 토큰 저장소 객체 재생성(재시작 모사) 후에도 원래 연결을 읽고 같은 입소 ID로 재발급 불가.
3. 결제서 연결 토큰 미기입 시 검토 필요 및 정산 증거 조회 전 차단.
4. 토큰 발급 파일이 없으면 `TOKEN_FILE_MISSING`, 자동 토큰 재생성 없음.
5. 같은 토큰으로 서로 다른 결제 제출 2건이 들어오면 양쪽 모두 중복 사용 차단.
6. 연결 참조가 일치하더라도 보호자명/반려견 이름이 불일치하면 검토 필요.
7. 입소 제출 ID 중복은 자동 연결 차단.
8. 토큰 발급기가 `PROD` 환경으로 요청되면 파일 작성 없이 거부.

GitHub 새 파일 구문 검사 PASS. 기존 코드의 실제 로직을 스텁 파일 저장소로 실행한 **V8 합성 시나리오 8 PASS / 0 FAIL**. 정확한 Windows PC Node/NTFS 실행은 사용자 확인 전. 기존 33개와 새 8개를 합치면 이번 후속 테스트 범위 **총 41개**.

### Windows PC 최종 확인 (API 키 불필요)

```powershell
cd "$HOME\mungtheland-contract-check"
if (git status --porcelain) { throw 'Git 변경 파일이 있어 중단합니다.' }
git fetch origin feature/dev-contract-archive-design
git switch --detach origin/feature/dev-contract-archive-design
cd .\guardian-auth-server
node --test .\dev-intake-payment-critical-path-synthetic.test.js .\tally-payment-intake-unique-store.test.js .\dev-payment-review-list.test.js .\dev-payment-link-audit.test.js
if ($LASTEXITCODE -ne 0) { throw 'DEV 토큰→결제→검토 경로 합성 테스트 실패' }
```

이 명령은 실제 연결된 서버/API에 접근하지 않으며 OS 임시 디렉터리에 **합성 파일만** 생성한 뒤 제거한다. 위 목록은 8+4+15+18 = **45개 테스트**가 예상된다. 과거 33개와 신규 8개의 합계만은 41개이지만, 이 명령에는 기존 발급기 테스트 4개도 추가되어 총 45개다.

계약서 원본·게시 버전·웹훅 HMAC·실제 서명자·결제 증빙·ERP 승인·원자적 이용권 발급은 여전히 실운영 NO-GO. 신규 비용 0원, 운영용 Tally `PRzER1`과 운영 ERP 무수정.

## 2026-12-01 신규 입소-토큰-결제-검토 통합 시험 사용자 PC 실측

사용자가 아래 4개 개발용 Node.js 테스트 파일 실행 결과를 제출함:

- `dev-intake-payment-critical-path-synthetic.test.js` (신규 E2E 8)
- `tally-payment-intake-unique-store.test.js` (토큰 저장 4)
- `dev-payment-review-list.test.js` (공동사업자 검토 화면 15)
- `dev-payment-link-audit.test.js` (결제 토큰 연결 감사 18)

결과: **45 tests / 45 pass / 0 fail / 0 skip / 0 cancelled / 0 todo**, 165.5589ms. `$LASTEXITCODE` 검사에서도 오류가 보고되지 않음.

확정 범위는 **사용자 Windows PC의 합성 입소→서버 토큰 발급→결제서 연결→공동사업자 검토→정산 누락 시 발급 차단** 회귀 테스트에 한정함. 실제 DEV Tally 신규 제출, 운영 전 과정을 포함한 E2E, 정산·이용권 발급 구현 및 실증은 **아직 미실행**.

다음 실제 확인: 현재 서버의 개발용 루프백 인증과 서버 토큰 저장 엔드포인트는 별도 `dev-intake-link-smoke.js`에 구현되어 있음. 이는 Firebase 공동사업자 인증을 사용해 임의의 `DEV-SMOKE-*` 테스트 ID로 **기존 DEV 서버 토큰 디렉터리에 합성 예약 파일을 생성**하고 조회·중복발급 차단·잘못된 인증 차단을 확인하는 테스트다. Tally 응답이나 운영 자료를 쓰지 않는다. 테스트 데이터가 DEV 보관 폴더에 남으므로 로컬 디렉터리 격리 및 권한 점검 없이 자동 실행하거나 운영 스토리지에 사용하지 않는다.

실제 DEV Tally 신입소/결제 E2E는 새 테스트 제출의 **해당 당시 표시된 약관(버전 및 시행일 포함) 확인**이 가능하고 별도 계약 원본 증거·서명·HMAC·결제 독립 증빙을 안전하게 수집할 수 있도록 준비된 후, 운영용 `PRzER1` 무변경 전제에서 진행한다. 2026-11-29 테스트 제출을 2026-12-07 시행 계약으로 소급 승인하지 않는다.

기존 4개 결제는 VERIFIED_DEV_LINK 1 / TOKEN_FILE_MISSING 2 / TOKEN_MISSING 1; 모두 `paymentEligible:false`, `passIssuable:false` 유지. 신규비용 0원, 운영 ERP 무수정.