# 멍더랜드 DEV 결제 확인 사전검증 — 개발 상태

이 문서는 **DEV 전용** 결제 확인 사전검증 코드의 범위와 남은 구현을 기록합니다. 기존 운영용 Tally, 실결제 승인, 이용권 발급은 수정하거나 실행하지 않습니다.

## 현재 연결된 기능

- `/dev/payment-review`: Firebase 공동사업자 로그인 상태에서 DEV 결제 응답과 입소 신청 연결을 조회합니다.
- `/api/dev/payment-confirmation/preview?paymentSubmissionId=<DEV_ID>`: 읽기 전용으로 해당 결제 응답의 *사전검증*을 수행합니다. Firebase ID 토큰은 `Authorization: Bearer` 헤더에만 사용합니다.
- `dev-payment-confirmation-dry-run.js`: 기존 `partner-payment-security.js`의 승인 정책을 재사용합니다. 독립적인 ERP 승인, 서명 계약, 결제 증빙, 완전한 결제 이력이 모두 서버에서 확인될 때만 `PLAN_ONLY`를 돌려줍니다. 이 상태도 실제 승인이나 발급이 아닙니다.
- `dev-payment-confirmation-preview-http.js`: 루프백·호스트·Origin·메서드·Firebase 인증 조건으로 조회를 제한하고, 승인/발급 플래그나 증빙 원문을 반환하지 않습니다.

## 현재 LIVE DEV 상태와 차단 이유

- 앞서 `2j2Z97L` 결제 제출이 `o9JOLlM` 입소 신청으로 연결된 것은 검증됐습니다.
- 하지만 DEV `DEV_결제증빙_이벤트` 시트에 확인된 결제 이벤트가 없고, 별도의 **신뢰할 수 있는 ERP 승인/서명계약/실입금·카드승인 증빙 조회 포트도 미연결**입니다.
- 따라서 현재 구동한 DEV 서버는 결제 연결 확인 후 `BLOCKED / TRUSTED_ERP_EVIDENCE_PORTS_REQUIRED`를 반환하도록 설정되어 있습니다. 결제 승인이나 이용권 발급을 허용하지 않습니다.
- Tally의 결제수단 선택(예: 현금결제)은 실제 결제 완료 증거가 아닙니다.

## 2026-12-01 결제증빙 이벤트 실제 현황 및 조회 연결

- 실제 DEV `DEV_결제증빙_이벤트` 시트는 헤더만 존재하며 결제 이벤트는 **0건**입니다.
- `dev-payment-evidence-event-readiness.js`는 고정된 DEV 스프레드시트/시트에서 **GET 조회만** 수행하고, 결제 제출 ID로 이벤트를 찾습니다.
- 입소 신청 연결을 서버에서 확인한 뒤 이벤트가 없으면 `BLOCKED / DEV_SETTLEMENT_EVIDENCE_ABSENT`를 반환합니다.
- 이벤트가 추가되더라도 시트의 문자열만으로 실제 입금을 인증할 수 없으므로 `DEV_SETTLEMENT_EVENT_INDEPENDENT_PROOF_REQUIRED`로 처리합니다.
- `dev-payment-confirmation-dry-run.js`와 로컬 `/api/dev/payment-confirmation/preview`에 연결했습니다. `writes:0`, `paymentEligible:false`, `passIssuable:false`를 유지합니다.
- 이 상태는 **결제 승인 구현 완료가 아니라 사전검증 및 근거 확인 단계**입니다.

## 결제 확인 중복·동시 실행 모의 검증

- `dev-payment-atomic-rehearsal.js`와 `dev-payment-atomic-rehearsal.test.js`를 추가했습니다.
- 서버의 기존 결제 보안 정책이 생성한 `PLAN_ONLY` 증빙만 시험 입력으로 허용합니다. DEV 프로젝트만 대상으로 하며 **실제 결제 승인은 수행하지 않습니다**.
- 요청 ID, ERP 신청 ID, 이용권 ID, 결제 참조번호에 대해 독립적인 SHA-256 키를 만들고, 한 번의 **메모리 원자적 처리 모의**에서 네 키의 중복을 확인합니다. 은행/카드 거래참조 및 보호자 개인정보는 결과에 출력하지 않습니다.
- 동일 요청이 40건 동시 발생해도 모의 기록 1건만 생성되며, 이후 동일한 요청의 반복은 재요청으로 처리됩니다. 다른 공동사업자가 나중에 다시 시도해도 시간·판정 ID 변경만으로 중복 기록되지 않도록 검증합니다.
- 모의 기록 수는 **프로세스 메모리**에만 존재합니다. `writes:0`, `paymentEligible:false`, `passIssuable:false`를 반환합니다.
- 현재 실제 결제 증빙이 없고, Firestore 등 실제 원자적 트랜잭션 저장소가 연결되지 않았으므로 **실제 승인·발급·시트 변경 기능은 여전히 비활성화**입니다.
- 단순 Google Sheets `appendRow` 또는 `values.update`는 독립적인 유일성 제약/원자적 CAS를 보장하지 않으므로 실제 승인 저장에 사용해서는 안 됩니다.

```powershell
cd "$HOME\mungtheland-dev\guardian-auth-server"
git pull --ff-only origin feature/staff-attendance-desktop
node --test .\dev-payment-atomic-rehearsal.test.js
```

## DEV ERP 연결 기록 읽기 전용 점검 (2026-12-01)

- \`dev-erp-mapping-readiness.js\`는 **DEV 결제서 스프레드시트**의 \`DEV_ID_연결검토\` 탭 \`A1:I1000\`만 조회합니다. 모든 분기는 \`status:BLOCKED\`, \`erpApproved:false\`, \`signedContractVerified:false\`, \`paymentEligible:false\`, \`passIssuable:false\`, \`writes:0\`으로 종료됩니다.
- 실제 DEV 시트의 현재 연결검토 기록은 \`xVG4R95\`의 \`NEEDS_REVIEW\` 1건이며, 이번 결제 \`2j2Z97L\`에 대응하는 행은 없습니다. 따라서 진단 예상 결과는 \`DEV_ERP_MAPPING_ROW_ABSENT\`입니다.
- **결제 Tally 제출에서 토큰 연결이 검증된 것**과 **ERP 신청 승인·계약 서명이 확인된 것**은 별개입니다. 심지어 \`LINKED\` 행에 ERP 신청 ID와 계약 ID가 있어도, 해당 행만으로 승인·서명을 확정하지 않습니다.
- \`dev-erp-mapping-audit.js\`는 기존 노트북 ADC를 활용하고 OAuth \`spreadsheets.readonly\` 범위만 요청하며, 고정 DEV 스프레드시트 외에는 조회하지 않습니다.

\`\`\`powershell
cd "$HOME\mungtheland-dev\guardian-auth-server"
git pull --ff-only origin feature/staff-attendance-desktop
node --test .\dev-erp-mapping-readiness.test.js
$env:GOOGLE_CLOUD_PROJECT = "mungtheland-guardian-test"
node .\dev-erp-mapping-audit.js 2j2Z97L
\`\`\`

**남은 차단 요소:** 서명 원본·계약 버전의 검증 가능한 조회, ERP 승인·상품 가격의 신뢰 가능한 조회, 독립적인 은행/카드 수납 증빙, 원자적 중복방지 저장. 새로운 독립 신뢰 포트 없이 Tally/Sheets의 수기 상태를 승인·서명·결제 증거로 승격시키지 않습니다.

## DEV ERP·서명 참조 읽기 전용 검증 (2026-12-01)

- 입소 신청서 DEV Sheets `1E0HjSRuAkiX1MNJBCllhewOH1kJ8pxHRHbVpccBFHnk`의 `시트1` 53개 열을 읽기 전용으로 검사한다.
- `dev-intake-contract-source-readiness.js`: 필수 동의 응답 AP, AR, AT, AV, AX와 서명 참조 AZ, 서명자 성함 BA를 확인한다.
- 실제 DEV 입소 신청 `o9JOLlM`: 필수 동의 선택 5/5, HTTPS 서명 참조 있음, 서명자 성함 일치. 하지만 원본 보존·서명 무결성·계약 버전 검증은 미완료로 유지한다.
- `dev-erp-contract-review.js`: 기존 로컬 발급 토큰으로 검증된 결제→입소 연결을 먼저 확인한 후 ERP 매핑과 서명 참조 상태를 별도 조회한다. 이름이나 전화번호로 자동 연결하지 않는다.
- 공동사업자 인증 필수 `GET /api/dev/erp-contract/readiness?paymentSubmissionId=<ID>`를 노트북 DEV 서버에 연결하고 직원 검토 화면에 `ERP·계약 검토` 버튼을 추가했다.
- 이번 결제 `2j2Z97L`의 ERP 연결검토 행은 현재 없으므로 `DEV_ERP_MAPPING_ROW_ABSENT`가 예상된다. 응답은 `erpApproved:false`, `contractSignedVerified:false`, `paymentEligible:false`, `passIssuable:false`, `writes:0`으로 제한된다.
- 실제 ERP 승인과 서명 원본의 법적·기술적 유효성 검증, 실제 결제 확정, 이용권 발급은 아직 연결하지 않았다.

노트북 DEV 서버를 중지한 뒤 GitHub 최신 브랜치를 받는다. 세 가지 단위 테스트 후 기존 런처로 서버를 다시 실행한다.

```powershell
cd "$HOME\mungtheland-dev\guardian-auth-server"
git pull --ff-only origin feature/staff-attendance-desktop
node --test .\dev-intake-contract-source-readiness.test.js .\dev-erp-contract-review.test.js .\dev-erp-contract-http.test.js
node .\mungtheland-start-laptop-dev.js
```

별도 PowerShell에서 `node .\dev-payment-review-http-smoke.js`를 실행한다. 종료 문구는 `DEV_PAYMENT_REVIEW_HTTP_SMOKE_PASS 17 checks; no writes`다.
## DEV 계약서 원본 무결성 검증 준비 (2026-12-01)

- 합성 테스트용 `admission-intake.js` 기본 계약 버전을 멍더랜드 이용계약서 **v1.1 / 2026-12-07 시행**으로 정합화했다. `admission-intake.test.js` 합성 계약 fixture도 v1.1로 업데이트했다. 실제 Tally나 기존 계약 건은 변경하지 않았다.
- 실제 DEV 입소 신청 `o9JOLlM`의 서명 참조는 `storage.tally.so`의 PNG 링크다. 이 링크는 **서명 이미지 참조**이며, 서명자가 실제로 의사를 표시했다거나 이용계약 전문이 보존됐다는 독립 증빙이 아니다.
- `dev-tally-signature-byte-readiness.js`: 고정된 DEV Google Sheet에서 입소 제출 ID 1건만 찾고, `AZ` 서명 참조가 HTTPS `storage.tally.so`의 허용된 이미지 URL인지 확인한다. 다른 호스트·리다이렉트·과대 파일을 차단한 상태로 **GET만** 수행한다. 이미지 바이트의 SHA-256을 측정하되 다운로드 결과를 파일이나 Google Sheets에 저장하지 않는다.
- `dev-tally-signature-byte-audit.js`: DEV 프로젝트와 읽기 전용 Sheets OAuth에 한정된 노트북 CLI다. 주소·보호자명·서명 URL/이미지 원문은 출력하지 않는다. 실제 실행은 노트북에서 확인해야 하며, URL이 만료됐으면 안전하게 오류로 반환한다.
- `dev-contract-original-integrity.js`: 추후 **별도의 서버 소유 불변 보관소**와 **독립적으로 승인·고정된 이용계약 전문 버전**이 마련되면 양쪽 SHA-256을 대조할 수 있는 검증 정책이다. 현재 실보관소/검증된 승인 기록 어댑터는 연결하지 않았으므로, 이 모듈은 단위 테스트만 가능한 상태다.
- 해시가 일치하더라도 신원·동의 의미·보존 절차가 검증된 것은 아니므로 `contractSignedVerified:false`, `paymentEligible:false`, `passIssuable:false`, `writes:0`을 유지한다.

```powershell
cd "$HOME\mungtheland-dev\guardian-auth-server"
git pull --ff-only origin feature/staff-attendance-desktop
node --test .\admission-intake.test.js .\dev-contract-original-integrity.test.js .\dev-tally-signature-byte-readiness.test.js
$env:GOOGLE_CLOUD_PROJECT = "mungtheland-guardian-test"
node .\dev-tally-signature-byte-audit.js o9JOLlM
```

- 이 CLI가 `DEV_SIGNATURE_DIGEST_MEASURED_ONLY`를 출력하면 **서명 이미지 바이트를 읽어 해시만 측정한 것**이다. 계약 확정이나 결제 승인의 근거는 아니다.
- 앞으로 필요한 증빙: 실제 계약 전문 v1.1 승인된 고정본, 원본 서명 이미지를 포함한 위탁 동의 시점의 묶음 자료, 검증된 제출 출처·서명자, 불변 보관의 저장 시각·무결성 증명, 신뢰할 수 있는 ERP 입소 승인 이벤트.
## 실제 확인 기능 구현 전 필수 과제

1. 신뢰 가능한 ERP 입소 승인·서명계약·승인 가격·이용권 대상 조회. Tally 이름·전화번호나 사용자가 입력한 ERP ID로 자동 승인하지 않습니다.
2. 은행 실제 입금, 카드 단말기 승인 내역 등 독립적으로 검증된 결제 증빙 연결. **현장 현금 수납은 별도 직원 확인·현금영수증/수납증빙·정책을 정한 뒤 지원**합니다.
3. 완전하고 신뢰 가능한 기존 결제 이력 조회, 결제수단별 거래참조 중복 방지, 동일 주문 중복 승인 방지.
4. 여러 서버나 동시 요청에도 안전한 **공유 분산 잠금/원자적 조건부 쓰기**, 쓰기 응답 불명확 시 조회 재조정, 운영 감사 로그.
5. 실제 결제 확인 이벤트를 저장한 다음에만 이용권 발급 게이트를 평가. 데이터가 없거나 증빙 불일치면 fail-closed.

## 노트북 DEV 검증

```powershell
cd "$HOME\mungtheland-dev\guardian-auth-server"
git pull --ff-only origin feature/staff-attendance-desktop
node --test .\dev-payment-evidence-event-readiness.test.js .\dev-payment-confirmation-dry-run.test.js .\dev-payment-confirmation-preview-http.test.js .\dev-payment-review-list.test.js
# 기존 DEV 서버를 최신 코드로 재시작한 이후 별도 PowerShell:
node .\dev-payment-review-http-smoke.js
```

이 테스트는 실제 결제 확인이나 이용권 발급을 실행하지 않습니다.

브라우저 `http://localhost:8787/dev/payment-review`에서 해당 행의 **사전검증** 버튼을 눌러 확인합니다. 연결된 결제 신청도 ERP/증빙 포트가 없으면 `검토 필요`로 표시됩니다.
