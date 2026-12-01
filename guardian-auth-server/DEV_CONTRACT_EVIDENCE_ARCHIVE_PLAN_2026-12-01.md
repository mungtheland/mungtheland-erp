# 멍더랜드 DEV 계약 증거 연결·보관 설계 (2026-12-01)

**상태: DESIGN ONLY / NEEDS_REVIEW / 읽기 전용 / 신규비용 0원.** 이 문서는 개발용 입소 신청서 `OQGrdk`와 독립 Google Sheets ERP를 위한 설계이다. 어떠한 실제 계약·결제·이용권 발급도 승인하지 않는다. 운영용 Tally `PRzER1`, 개발용 결제서 `VpJWxM` 및 운영 ERP는 수정하지 않는다.

## 검증 완료된 실제 사실

| 항목 | 현재 검증 범위 |
| --- | --- |
| 현재 DEV Tally 블록 | 150개, SHA-256 `18e124a7d0a5ad225da9d862320b3cc9b7ce13ee7daa021d08b11c61e69e19b3` |
| 현재 DEV 정적 TEXT | 16/16 `safeHTMLSchema` 해석 성공, 실패 0 |
| 계약 전문 표지 | 제1~8조, 버전 1.0, 시행일 2026-12-07 **현재 양식에서 탐지** |
| 당시 자동 저장 버전 화면 | 2026-11-29 오후 2:02, 버전 1.0 화면 사본 확보 |
| 12건 DEV 테스트 제출 | Google Sheets 복사한 ID 집합과 Tally REST ID 집합 12/12 일치. REST 제출 12건 모두 2026-11-29 오후 2:03(KST 가정) 이후 |
| 당시 유효 계약 | **아님**. 시행일 2026-12-07 이전 제출이므로 소급 유효화 금지 |
| 서명 이미지 | PNG 파일 12건 읽기 성공; 10개 고유 해시; 1개의 동일 이미지가 3건의 테스트 제출에 사용됨. 테스트 패턴이지 위조의 확증 아님 |

주의: 현재 양식의 150개 블록 SHA-256은 **제출 당시 게시된 계약 전문 해시가 아니다.** 현재 블록의 질문·설명·조건식까지 포함한 참고 지문이다. Tally UI 자동저장 버전 기록은 고객에게 그 버전이 게시되거나 노출되었다는 증거가 아니다.

## 신규 합성 DEV 모듈

- `guardian-auth-server/dev-contract-evidence-linkage-plan.js`: 기록별 **요구 증거의 누락/불일치 종류를 메모리에서만** 평가하는 순수 함수. 현재 질문 핀 ID 8개 참조.
- `guardian-auth-server/dev-contract-evidence-linkage-plan.test.js`: 완전한 합성 입력이어도 승인·발급 금지, 2026-11-29 시행 전 응답, 5개 필수 동의, 마케팅 거부 존중, 제출 ID 불일치, 3회 중복 서명 이미지, 웹훅 서명/재전송 방지, 아카이브 불변성, 개인정보 미출력 등 테스트 14개.
- 해당 모듈은 호출자가 제공하는 `...Verified:true` 같은 필드를 **독립적으로 인증하지 않는다**. 따라서 필드가 모두 true여도 `upstreamClaimsAuthenticated:false`, `contractSignedVerified:false`, `paymentEligible:false`, `passIssuable:false`, `deploymentAllowed:false`. 현재 ERP 승인·결제·발급 호출과 미연결.
- 반환은 고정된 reason code별 건수만 포함. **개별 제출 ID, 보호자 이름, 실제 약관 문구, 서명 URL, accessToken, 서명 이미지, 비밀키, 해시 원문을 콘솔·GitHub에 출력하지 않는다.**
- 기존 12건은 증거 연결 설계의 예외 테스트 케이스. 미래 신규 계약 근거로 승격하지 않는다.

## 향후 실제 계약 1건에 필요한 증거 단위

1. **소스와 시각**: 서명이 접수된 개발/운영 양식의 정확한 formId, submissionId, provider eventId, 제출 시각(UTC + KST), 사용된 양식의 실제 게시 버전 식별자. 동일 제출 ID의 재접수 또는 이벤트 재전송을 구별할 신뢰 가능한 중복 검출.
2. **서명 당시 약관 원문**: 서명자가 그 제출에 실제로 보았던 **전문 바이트**(PDF/HTML 등 검증 가능한 보존 형태), 문서 SHA-256, 정확한 버전(정식용 1.1 예정), 시행일, 정책 내용. 현재 GET /forms 해시나 화면 캡처만 재사용하지 않음.
3. **필수 동의 다섯 건**: contract(`vE2g4D`), safety(`Kv0OLV`), disclosure(`Lv0VXp`), emergency(`pRV5GB`), privacy(`1DEOMl`) 질문 ID와 제출별 **실제 응답값**의 일대일 연결. `TRUE` 문자열만 보고 자동 진정성/법적 서명 확정 금지.
4. **선택 동의**: marketing(`Mv5PLA`)은 `false` 또는 `동의하지 않음`을 별도 보존한다. 마케팅 거부를 유치원 입소 필수 동의로 취급하지 않는다.
5. **전자서명 바이트**: signature(`JX0GLR`)에 해당하는 원본 PNG 바이트, SHA-256, 크기·형식, 해당 submissionId, 작성자 이름 재입력(`gY4gL4`)과 연결. 이름 문자열 일치는 신원인증이 아니다. 같은 이미지가 서로 다른 제출에 나타나면 직원 검토하되 곧바로 위조로 판단하지 않음.
6. **출처·전송 인증**: Tally `Tally-Signature` 헤더의 HMAC-SHA256 서명 비밀키 검증, 허용 양식 ID 고정, eventId 재전송 방지, webhook payload와 REST submissionId 대조. REST API 인증과 webhook HMAC 인증은 별개.
7. **보관과 접근통제**: 계약서 원문·서명 PNG·필수 동의 내역·검증 스냅샷을 **별도 접근제한된 개인 저장소**에서 보호하고 제출 ID에 연결. Google Sheets에는 파일 저장소 식별자와 증거 검증 상태만 저장하는 방안 검토. 현재 무료 Drive/로컬 백업 자원 범위 내에서 설계 가능하나 **불변 저장·권한·백업·복원 검증 없이는 보관 성공으로 간주하지 않음**.
8. **보존기한**: 현 이용계약서 문구에 따른 계약 종료일부터 2년을 저장·삭제 정책에서 별도 추적. 제출일이나 시행일로부터 단순 2년 계산하지 않는다.

## 상태 전이 제한 (아직 미구현)

`RECEIVED → SOURCE_AUTHENTICATED → TERMS_AT_SUBMISSION_BOUND → CONSENTS_AND_SIGNATURE_BOUND → ARCHIVE_VERIFIED → STAFF_REVIEW`

- 위 단계들은 **향후 설계의 개념적 상태**이고, 실제 코드/DB 자동 상태 전이는 구현되어 있지 않다.
- 증거 하나라도 없으면 `NEEDS_REVIEW`, 자동 ERP 승인/결제 확인/정기권 발급은 계속 차단.
- `STAFF_REVIEW`가 완료되어도 운영 승인/발급 권한의 별도 설계 및 법적 요건 확인 없이는 릴리스 불가.
- 실제 고객 데이터를 써야 하는 순간에는 **개발용 시험과 분리된 권한·접근통제·백업/보존 정책·개별 허가**가 필요하다.

## 로컬 무자격증명 테스트

현재 코드 변경을 점검하기 위한 **합성 테스트만** 실행한다. Tally API 키, 클립보드, 실제 제출 ID는 필요 없다.

```powershell
cd "$HOME\mungtheland-contract-check"
if (git status --porcelain) { throw "Git 변경 파일이 있어 중단합니다." }
git fetch origin feature/dev-contract-archive-design
git switch --detach origin/feature/dev-contract-archive-design
cd .\guardian-auth-server
node --test .\dev-contract-evidence-linkage-plan.test.js
```

## 공식 근거

- Tally Webhooks: https://tally.so/help/webhooks — 무료 웹훅, `Tally-Signature` HMAC 확인, 전달 실패 시 재시도
- Tally Electronic signatures: https://tally.so/help/electronic-signatures — 서명 필드, PDF 내 서명, 응답/웹훅 연동
- Tally File uploads: https://tally.so/help/file-uploads — 다운로드 URL의 토큰을 유출하지 말 것

**유의**: 이 문서는 **시스템 설계·테스트 결과**로서 독립적인 전자계약의 법적 효력 판단이나 Tally가 발행한 증명서는 아니다.


## 2026-12-01 추가 구현: 로컬 합성 계약·서명 보관 및 ERP 차단 통합시험

**구현 범위는 '합성 데이터만 저장 가능한 실제 로컬 파일 I/O'이다. 실제 고객 계약의 보관 엔진이 아니며 보호자 이름·서명·Tally 파일 URL·계약 전문을 입력받지 않는다.**

- `dev-contract-synthetic-local-archive.js`: `OQGrdk`, 합성 ID `SYNTHETIC_DEV_*`와 고정 공개 테스트 계약 문자열·가짜 1x1 PNG만 저장. 사용자 지정 기존 로컬 폴더에 계약 fixture, PNG fixture, SHA-256 영수증(JSON) 3개를 작성하고 재열람 시 고정 fixture와 영수증을 대조.
- 경로 조작/타 양식/실제 고객 ID 거부, 기존 fixture ID 덮어쓰기 거부, 파일 변조 탐지, 심볼릭 링크 파일 차단.
- 한계: 별도 변경 불가 스토리지·독립 백업·ACL/Windows NTFS 권한 검증·실제 웹훅 출처 증명 없음. 로컬 해시 확인은 **법적 증거 불변성이나 계약 유효성 증명이 아니며**, 운영 환경 동시실행 경쟁 처리도 완료되지 않음.
- `dev-contract-synthetic-local-archive.test.js`: 실파일 생성/재확인, 원문·PNG·영수증 변조, 중복 저장, 잘못된 양식, 경로 조작, 외부 ID 거부 등 10개 회귀 케이스. 로컬 Node.js 동등 프로토타입 10 PASS, GitHub의 정확한 최종 버전에 대한 Windows 실행은 사용자 확인 전.
- `dev-contract-to-erp-critical-path-synthetic.test.js`: 기존 `dev-contract-evidence-linkage-plan.js`와 합성 보관 파일을 함께 시험하는 3개 추가 케이스. 시행 전 계약, 변조된 서명, 합성 입력의 all-true 플래그에서도 계약 승인·결제·이용권 발급 차단 유지. **실제 결제서 VpJWxM 또는 실운영 PassIssue 함수에는 아직 연결되지 않음.**
- Tally·Google Sheets·ERP 운영 데이터 쓰기 0, 신규 유료 인프라 0원.

### Windows 개발 PC 안전 실행

```powershell
cd "$HOME\mungtheland-contract-check"
if (git status --porcelain) { throw "Git 변경 파일이 있어 중단합니다." }
git fetch origin feature/dev-contract-archive-design
git switch --detach origin/feature/dev-contract-archive-design
cd .\guardian-auth-server
node --test .\dev-contract-synthetic-local-archive.test.js .\dev-contract-to-erp-critical-path-synthetic.test.js
if ($LASTEXITCODE -ne 0) { throw "합성 보관·차단 통합테스트 실패" }
```

테스트는 OS 임시 폴더에 합성 파일만 저장하고 테스트 종료 시 삭제한다. API 키, 클립보드, 실제 제출 ID가 필요 없다.

### 이후 남은 실제 연결 차단점

1. 실제 ERP `PassIssue`·결제확인·출석차감 함수의 개발용 코드 및 호출 경로를 확인해 읽기 전용 사전 검증 삽입 지점 특정.
2. 개발용 결제서 `VpJWxM`의 Hidden field 제출 ID 연결 상태를 실제 DEV 데이터로 검증. 운영용 결제서·입소 신청서 무수정.
3. 2026-12-07 이후 신규 계약의 **제출 당시 표시된 버전 1.1 원문, HMAC 출처, 별도 접근·백업 관리** 확보 전 자동 승인/결제/발급 차단 유지.
