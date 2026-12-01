# 멍더랜드 DEV 계약 증거 연결·보관 설계 (2026-12-01)

**상태: DESIGN ONLY / NEEDS_REVIEW / 읽기 전용 / 신규비용 0원.** 이 문서는 개발용 입소 신청서 \`OQGrdk\`와 독립 Google Sheets ERP를 위한 설계이다. 어떠한 실제 계약·결제·이용권 발급도 승인하지 않는다. 운영용 Tally \`PRzER1\`, 개발용 결제서 \`VpJWxM\` 및 운영 ERP는 수정하지 않는다.

## 검증 완료된 실제 사실

| 항목 | 현재 검증 범위 |
| --- | --- |
| 현재 DEV Tally 블록 | 150개, SHA-256 \`18e124a7d0a5ad225da9d862320b3cc9b7ce13ee7daa021d08b11c61e69e19b3\` |
| 현재 DEV 정적 TEXT | 16/16 \`safeHTMLSchema\` 해석 성공, 실패 0 |
| 계약 전문 표지 | 제1~8조, 버전 1.0, 시행일 2026-12-07 **현재 양식에서 탐지** |
| 당시 자동 저장 버전 화면 | 2026-11-29 오후 2:02, 버전 1.0 화면 사본 확보 |
| 12건 DEV 테스트 제출 | Google Sheets 복사한 ID 집합과 Tally REST ID 집합 12/12 일치. REST 제출 12건 모두 2026-11-29 오후 2:03(KST 가정) 이후 |
| 당시 유효 계약 | **아님**. 시행일 2026-12-07 이전 제출이므로 소급 유효화 금지 |
| 서명 이미지 | PNG 파일 12건 읽기 성공; 10개 고유 해시; 1개의 동일 이미지가 3건의 테스트 제출에 사용됨. 테스트 패턴이지 위조의 확증 아님 |

주의: 현재 양식의 150개 블록 SHA-256은 **제출 당시 게시된 계약 전문 해시가 아니다.** 현재 블록의 질문·설명·조건식까지 포함한 참고 지문이다. Tally UI 자동저장 버전 기록은 고객에게 그 버전이 게시되거나 노출되었다는 증거가 아니다.

## 신규 합성 DEV 모듈

- \`guardian-auth-server/dev-contract-evidence-linkage-plan.js\`: 기록별 **요구 증거의 누락/불일치 종류를 메모리에서만** 평가하는 순수 함수. 현재 질문 핀 ID 8개 참조.
- \`guardian-auth-server/dev-contract-evidence-linkage-plan.test.js\`: 완전한 합성 입력이어도 승인·발급 금지, 2026-11-29 시행 전 응답, 5개 필수 동의, 마케팅 거부 존중, 제출 ID 불일치, 3회 중복 서명 이미지, 웹훅 서명/재전송 방지, 아카이브 불변성, 개인정보 미출력 등 테스트 14개.
- 해당 모듈은 호출자가 제공하는 \`...Verified:true\` 같은 필드를 **독립적으로 인증하지 않는다**. 따라서 필드가 모두 true여도 \`upstreamClaimsAuthenticated:false\`, \`contractSignedVerified:false\`, \`paymentEligible:false\`, \`passIssuable:false\`, \`deploymentAllowed:false\`. 현재 ERP 승인·결제·발급 호출과 미연결.
- 반환은 고정된 reason code별 건수만 포함. **개별 제출 ID, 보호자 이름, 실제 약관 문구, 서명 URL, accessToken, 서명 이미지, 비밀키, 해시 원문을 콘솔·GitHub에 출력하지 않는다.**
- 기존 12건은 증거 연결 설계의 예외 테스트 케이스. 미래 신규 계약 근거로 승격하지 않는다.

## 향후 실제 계약 1건에 필요한 증거 단위

1. **소스와 시각**: 서명이 접수된 개발/운영 양식의 정확한 formId, submissionId, provider eventId, 제출 시각(UTC + KST), 사용된 양식의 실제 게시 버전 식별자. 동일 제출 ID의 재접수 또는 이벤트 재전송을 구별할 신뢰 가능한 중복 검출.
2. **서명 당시 약관 원문**: 서명자가 그 제출에 실제로 보았던 **전문 바이트**(PDF/HTML 등 검증 가능한 보존 형태), 문서 SHA-256, 정확한 버전(정식용 1.1 예정), 시행일, 정책 내용. 현재 GET /forms 해시나 화면 캡처만 재사용하지 않음.
3. **필수 동의 다섯 건**: contract(\`vE2g4D\`), safety(\`Kv0OLV\`), disclosure(\`Lv0VXp\`), emergency(\`pRV5GB\`), privacy(\`1DEOMl\`) 질문 ID와 제출별 **실제 응답값**의 일대일 연결. \`TRUE\` 문자열만 보고 자동 진정성/법적 서명 확정 금지.
4. **선택 동의**: marketing(\`Mv5PLA\`)은 \`false\` 또는 \`동의하지 않음\`을 별도 보존한다. 마케팅 거부를 유치원 입소 필수 동의로 취급하지 않는다.
5. **전자서명 바이트**: signature(\`JX0GLR\`)에 해당하는 원본 PNG 바이트, SHA-256, 크기·형식, 해당 submissionId, 작성자 이름 재입력(\`gY4gL4\`)과 연결. 이름 문자열 일치는 신원인증이 아니다. 같은 이미지가 서로 다른 제출에 나타나면 직원 검토하되 곧바로 위조로 판단하지 않음.
6. **출처·전송 인증**: Tally \`Tally-Signature\` 헤더의 HMAC-SHA256 서명 비밀키 검증, 허용 양식 ID 고정, eventId 재전송 방지, webhook payload와 REST submissionId 대조. REST API 인증과 webhook HMAC 인증은 별개.
7. **보관과 접근통제**: 계약서 원문·서명 PNG·필수 동의 내역·검증 스냅샷을 **별도 접근제한된 개인 저장소**에서 보호하고 제출 ID에 연결. Google Sheets에는 파일 저장소 식별자와 증거 검증 상태만 저장하는 방안 검토. 현재 무료 Drive/로컬 백업 자원 범위 내에서 설계 가능하나 **불변 저장·권한·백업·복원 검증 없이는 보관 성공으로 간주하지 않음**.
8. **보존기한**: 현 이용계약서 문구에 따른 계약 종료일부터 2년을 저장·삭제 정책에서 별도 추적. 제출일이나 시행일로부터 단순 2년 계산하지 않는다.

## 상태 전이 제한 (아직 미구현)

\`RECEIVED → SOURCE_AUTHENTICATED → TERMS_AT_SUBMISSION_BOUND → CONSENTS_AND_SIGNATURE_BOUND → ARCHIVE_VERIFIED → STAFF_REVIEW\`

- 위 단계들은 **향후 설계의 개념적 상태**이고, 실제 코드/DB 자동 상태 전이는 구현되어 있지 않다.
- 증거 하나라도 없으면 \`NEEDS_REVIEW\`, 자동 ERP 승인/결제 확인/정기권 발급은 계속 차단.
- \`STAFF_REVIEW\`가 완료되어도 운영 승인/발급 권한의 별도 설계 및 법적 요건 확인 없이는 릴리스 불가.
- 실제 고객 데이터를 써야 하는 순간에는 **개발용 시험과 분리된 권한·접근통제·백업/보존 정책·개별 허가**가 필요하다.

## 로컬 무자격증명 테스트

현재 코드 변경을 점검하기 위한 **합성 테스트만** 실행한다. Tally API 키, 클립보드, 실제 제출 ID는 필요 없다.

\`\`\`powershell
cd "$HOME\mungtheland-contract-check"
if (git status --porcelain) { throw "Git 변경 파일이 있어 중단합니다." }
git fetch origin feature/dev-contract-archive-design
git switch --detach origin/feature/dev-contract-archive-design
cd .\guardian-auth-server
node --test .\dev-contract-evidence-linkage-plan.test.js
\`\`\`

## 공식 근거

- Tally Webhooks: https://tally.so/help/webhooks — 무료 웹훅, \`Tally-Signature\` HMAC 확인, 전달 실패 시 재시도
- Tally Electronic signatures: https://tally.so/help/electronic-signatures — 서명 필드, PDF 내 서명, 응답/웹훅 연동
- Tally File uploads: https://tally.so/help/file-uploads — 다운로드 URL의 토큰을 유출하지 말 것

**유의**: 이 문서는 **시스템 설계·테스트 결과**로서 독립적인 전자계약의 법적 효력 판단이나 Tally가 발행한 증명서는 아니다.
