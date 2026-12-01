# 멍더랜드 DEV Tally 서명·동의 연결점검 — 2026-12-01

범위: 기존 DEV Google Sheets 읽기 전용, 신규 비용 0원, 운영 Tally·Google Sheets·클라우드 쓰기 없음. 아래 기록에는 고객 식별정보, 서명 이미지, 제출 ID, 비밀키, URL의 토큰 값이 없음.

## 실제 시트 조회 결과

- 소스: 개발용 입소 신청서 연결 시트, 시트1, 53열. A1:C40, D1:D40, AO1:BA40만 조회.
- 데이터 12건의 제출일은 모두 2026-11-29. 현재 관찰된 계약서 시행일 2026-12-07보다 이전.
- 각 행에 고유한 Submission ID 12개, 별개 서명 URL 12개와 5가지 필수 동의 TRUE가 있음.
- 사진·영상 홍보 항목은 12건 모두 동의하지 않음으로 별도 저장.
- 서명자 재입력 이름과 동일 행의 최초 보호자 이름은 12건 모두 문자열 일치. 실제 신원 증명이 아님.
- 서명 URL은 모두 HTTPS storage.tally.so이고 id, accessToken, signature라는 매개변수 이름을 가짐. 이 링크는 인증된 접근과 같은 효과가 있을 수 있으므로 원문을 GitHub/로그/웹 검색/외부 검증서비스에 전송하지 않음.
- 서명 URL의 HTTP 접근, 원본 이미지 바이트, 이미지 SHA-256, 당시 published revision, 원본 계약 전문, 실제 Tally webhook field key는 아직 검증하지 않았음.

## 이번 개발 브랜치 추가 코드

- dev-tally-sheet-evidence-audit.js + .test.js: 53열 헤더·고유 ID·동의 5개 TRUE·서명 참조 형식·같은 행 성명 일치·시행일 이전 여부 검사. 순수 함수, 비식별 집계만 출력. 16개 합성 테스트.
- dev-tally-form-metadata-readonly.js + .test.js: Tally API GET /forms/F1Q94W만 허용하며 체크박스·서명·텍스트 블록의 uuid/groupUuid 후보를 조회. 서명 자체, 과거 개별 제출, 원본 field key를 증명하지 않음. 11개 합성 테스트.
- dev-tally-form-metadata-readonly-check.js: 사용자 PC에서만 선택적으로 API 키로 현재 DEV form metadata를 한 번 GET. 비밀키·양식 JSON 원문은 출력하지 않으며 POST, PATCH, DELETE, 수정 기능 없음. 키가 제공되지 않으면 실제 Tally API는 호출되지 않음.
- 신규 테스트 총 27개. 마지막 사용자 확인 977 PASS 이후 별도 추가한 계약 경로 안전 테스트 2개 포함하여 예상 전체 1006개 (실행 확인 필요).

## 사용 조건

공식 Tally API는 무료 플랜에서도 사용 가능하며 GET 양식 조회에 API 키가 필요함: https://tally.so/help/api . 공식 schema: https://developers.tally.so/blocks-reference/question 및 https://developers.tally.so/blocks-reference/signature .

1. GitHub DEV 브랜치 소스 최신화 전 git status --short가 빈 상태인지 확인.
2. 해당 PC에서 node --test dev-tally-sheet-evidence-audit.test.js, node --test dev-tally-form-metadata-readonly.test.js, npm.cmd test 실행.
3. API 키가 있는 경우에만 임시 환경변수 MD_DEV_TALLY_API_KEY로 지정하여 node dev-tally-form-metadata-readonly-check.js 실행. API 키를 채팅, README, GitHub에 붙여넣지 않음. 실행 후 환경변수 즉시 삭제.

주의: API GET은 현재 양식 구조만 조회함. groupUuid와 실제 webhook question_* key를 같다고 가정하지 말 것. 2026-11-29 제출의 2026-12-07 약관 소급 인정 금지. 모든 결과에서 NEEDS_REVIEW, contractSignedVerified:false, paymentEligible:false, passIssuable:false, deploymentAllowed:false 유지. 실제 발급/결제 또는 운영 Tally 수정 금지.

## 실제 질문 ID 확인: 읽기 전용 GET /questions 추가 (2026-12-01)

Tally 공식 문서의 GET /forms/{formId}/questions 는 질문별 id, title, fields[].uuid와 blockGroupUuid를 반환한다. 개발용 내부 form ID F1Q94W에만 고정하여 다음 파일을 추가했다:

- dev-tally-questions-readonly.js — API 응답에서 계약서 동의 5개, 홍보 선택, 서명, 서명자 이름 8개를 인식하고 현재 양식의 실제 질문 id·필드 uuid를 후보로 출력. 중복/누락/타 양식/잘못된 ID는 NEEDS_REVIEW로 격리. 제출 당시 버전이나 웹훅 field key의 확증으로 승격하지 않음.
- dev-tally-questions-readonly.test.js — 신규 합성 테스트 11개.
- dev-tally-questions-readonly-check.js — 임시 환경변수 MD_DEV_TALLY_API_KEY를 사용해 HTTPS api.tally.so/forms/F1Q94W/questions GET만 1회 실행. 사용자 응답·서명 URL·다운로드 데이터·원문 키를 로그/파일에 저장하지 않음.

공식 근거:
https://developers.tally.so/api-reference/endpoint/forms/questions/list
https://developers.tally.so/api-reference/api-keys

중요 보안: Tally API key는 사용자 단위로 권한이 부여되어 운영 양식 접근 권한도 포함될 수 있다. 키를 채팅이나 GitHub에 업로드하지 말고, 단발성 테스트 후 환경변수를 삭제한다. 과거 2026-11-29 응답을 2026-12-07 약관에 소급하여 승인하지 않는다.

기존 사용자 확인 1006 PASS + 이번 11개 = 예상 전체 1017개. 추가 시험 미실행 상태에서 PASS를 확정하지 않음.

개발용 PowerShell:
~~~
cd "$HOME\mungtheland-contract-check"
$changes = git status --porcelain
if ($changes) { throw "작업 트리에 변경 파일이 있어 중단합니다." }
git fetch origin feature/dev-contract-archive-design
git switch --detach origin/feature/dev-contract-archive-design
cd .\guardian-auth-server
node --test .\dev-tally-questions-readonly.test.js
npm.cmd test

# 모든 테스트 0 FAIL 확인 후, Tally API 키를 가진 사용자가 선택적으로 실행
$secure = Read-Host "Tally API key (입력 숨김)" -AsSecureString
$p = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $env:MD_DEV_TALLY_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($p)
  node .\dev-tally-questions-readonly-check.js
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p)
  Remove-Item Env:MD_DEV_TALLY_API_KEY -ErrorAction SilentlyContinue
}
~~~


## Tally Questions GET 실패 진단 보완 — 2026-12-01

사용자 PC에서 질문 조회 실행 시 `DEV_QUESTIONS_GET_NON_SUCCESS`가 출력되었으나 이전 코드에는 HTTP 응답 상태가 빠져 있어 원인을 판단할 수 없었다. 공식 Tally 개발 문서의 질문 조회 경로 `GET /forms/{formId}/questions`는 맞다. 실패 원인은 **확인되지 않았고** 키 재발급을 먼저 할 필요가 없다.

- `dev-tally-questions-readonly.js`는 비-200 응답에서 HTTP 상태 번호만 진단에 반환하도록 수정. 400=BAD_REQUEST, 401=AUTH_INVALID, 403=ACCESS_FORBIDDEN, 404=FORM_NOT_FOUND, 429=RATE_LIMITED, 5xx=SERVER_ERROR. 비정상 응답 객체/200 빈 본문도 별도 분류.
- 원본 HTTP 본문, Authorization header, API 키 또는 다른 양식의 목록/고객 제출 데이터는 **절대 출력하지 않음**.
- `dev-tally-questions-readonly-check.js`의 출력 문구는 성공 오인을 막기 위해 `DEV_QUESTIONS_HTTP_DIAGNOSTIC_COMPLETE`로 변경.
- `dev-tally-questions-readonly.test.js`에 인증 실패/권한/없는 양식/서버 오류/빈 응답/원문 비노출 회귀 테스트 **4개 추가**. 직전 사용자 확인 1017 PASS + 신규 4개 = **예상 1021개**. 전량 PASS는 사용자 PC에서 확인 필요.
- 404면 저장된 웹훅 내부 formId와 Tally API의 formId가 다를 가능성 등을 **별도로 확인**할 것. 운영용 formId로 자동 재시도하거나 API를 통해 양식을 수정/복원하지 않는다.

공식 문서: https://developers.tally.so/api-reference/endpoint/forms/questions/list , https://developers.tally.so/api-reference/introduction .

PC에서 실행:
~~~powershell
cd "$HOME\mungtheland-contract-check"
$changes = git status --porcelain
if ($changes) { throw "작업 파일 변경으로 중단합니다." }
git fetch origin feature/dev-contract-archive-design
git switch --detach origin/feature/dev-contract-archive-design
cd .\guardian-auth-server
node --test .\dev-tally-questions-readonly.test.js
npm.cmd test

$secure = Read-Host "Tally API Key" -AsSecureString
$p = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $env:MD_DEV_TALLY_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($p)
  node .\dev-tally-questions-readonly-check.js
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p)
  Remove-Item Env:MD_DEV_TALLY_API_KEY -ErrorAction SilentlyContinue
}
~~~

실제 진단 메시지의 **reason / httpStatus만** 공유하고 API 키·원본 요청/응답·서명 링크는 절대 공유하지 않는다. 새 인프라 생성·유료 기능 사용·운영 Tally 변경 없음.


## 404 후속 원인 확인: 공식 GET /forms (2026-12-01)

- 사용자 PC에서 공식 Questions API 요청 `GET /forms/F1Q94W/questions`가 실제 HTTP 404로 판명됨. 이 사실만으로 API 키 불량/양식 삭제/잘못된 ID 중 어느 것이 원인인지 확정할 수 없음.
- Tally 개발 문서에서 `GET /forms/{formId}/questions`와 `GET /forms` 두 경로가 공식 확인됨.
- 신규 `dev-tally-forms-list-readonly.js`, `.test.js`, `dev-tally-forms-list-readonly-check.js`를 GitHub DEV 브랜치에 추가. 제한된 `GET /forms?page=1&limit=500` 요청만 1회 수행하여 계정에서 접근 가능한 양식 메타데이터 목록을 열람. 제출기록/서명/고객 답변은 조회하지 않음.
- 출력은 목록 건수, 기존 예상 ID `F1Q94W`의 존재 여부, 개발용 공유 URL slug `OQGrdk`의 ID 일치 여부, **멍더랜드 입소 계약서로 보이는 후보의 ID만** 포함. 이름이 같은 운영/개발 양식이 있을 수 있으므로 이름 일치만으로 DEV라고 확정하거나 기존 고정 form ID를 자동 교체하지 않음.
- GET /forms 응답의 다른 양식 이름, workspace ID, 사용자 레코드, API 키, HTTP 본문 원문은 터미널/GitHub/공유결과에 출력하지 않음. 페이지가 더 있으면 `MORE_PAGES_NOT_CHECKED`로 표시.
- 합성 테스트 신규 9개를 작성해 독립 로직 점검 9 PASS. 직전 사용자 PC에서 1021 PASS, 0 FAIL 확인되었고 신규 9개는 아직 전체 Node.js 테스트 미실행. 전체 예상 1030개.

### 안전 실행

```powershell
cd "$HOME\mungtheland-contract-check"
$changes = git status --porcelain
if ($changes) { throw "Git 변경 파일이 있으므로 중단합니다." }
git fetch origin feature/dev-contract-archive-design
git switch --detach origin/feature/dev-contract-archive-design
cd .\guardian-auth-server
node --test .\dev-tally-forms-list-readonly.test.js
npm.cmd test

$secure = Read-Host 'Tally API Key (숨김 입력)' -AsSecureString
$p = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $env:MD_DEV_TALLY_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($p)
  node .\dev-tally-forms-list-readonly-check.js
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p)
  Remove-Item Env:MD_DEV_TALLY_API_KEY -ErrorAction SilentlyContinue
}
```

공식 근거: https://developers.tally.so/api-reference/endpoint/forms/list ; https://developers.tally.so/api-reference/endpoint/forms/questions/list .

결제·발급·실계약 승인 차단 유지. 추가 인프라 신규비용 0원. 운영용 Tally 포함 그 어떤 양식도 수정·삭제하지 않음.

## 실제 Tally GET /forms 결과를 이용한 조회 대상 정정 (2026-12-01)

사용자 PC에서 인증된 `GET /forms?page=1&limit=500` 반환 집계:

- 총 목록 4건, `hasMore:false`, 과거 설정 ID `F1Q94W` 미포함.
- 개발용 공개 공유 ID와 동일한 `OQGrdk`가 `items[].id`에 존재.
- 입소 계약서 제목 후보로 개발용 `OQGrdk`와 **운영용 `PRzER1`**이 함께 확인됨. 이름이 같으므로 제목 일치만으로 대상 판정 금지.
- Questions API 최초 404는 `GET /forms/F1Q94W/questions`를 고정 호출해서 발생했음. 계정 자체에서 API가 작동한 것은 양식 목록 응답으로 확인됨.

수정 내역: `dev-tally-form-metadata-readonly.js`의 현재 DEV API 양식 ID를 `OQGrdk`로 변경하여 `GET /forms/OQGrdk` 및 `GET /forms/OQGrdk/questions`가 되도록 함. 관련 단위 테스트 2개 파일에서 **`PRzER1`, `F1Q94W`는 금지 대상**으로 유지하며 새 고정 경로 검사.

경고: 기존 웹훅 검증 픽스처의 `F1Q94W`와 실제 API에서 확인한 현재 양식 ID의 불일치 원인은 별도 조사 필요. **웹훅의 과거 ID/검증 코드/실제 원본 서명 이벤트는 임의로 변조하지 않음.** API 목록의 ID만으로 과거 webhook이 입증되거나 2026-11-29 서명 기록이 승인되는 것은 아님.

새 테스트 사례 추가 없이 기존 테스트 1021개 대상의 소스만 보정. 별도 JS 테스트 점검 26 PASS, 0 FAIL(Windows에서 전체 Node 테스트 재실행 전). 사용자가 1021 PASS 재확인 후, 기존에 보관한 API 키로 질문 조회를 재시도할 수 있음. GitHub/Tally 운영용 문서·Google Sheets/Firestore/결제·이용권에 수정 없음.

공식 API 안내: https://developers.tally.so/api-reference/endpoint/forms/list ; https://developers.tally.so/api-reference/endpoint/forms/questions/list .

## 실제 DEV 현재 질문 8개 매핑 확보 및 제출별 원본 ID 대조 준비 — 2026-12-01

사용자 PC에서 API 키로 `GET /forms/OQGrdk/questions` 요청에 성공. 결과 `DEV_CURRENT_QUESTIONS_OBSERVED_ONLY` / `questionCatalogObserved:true` / `questionIdsLinkedToCurrentForm:true` / 질문 45개 / 필수 8개 모두 인식 / 중복 0 / 잘못된 항목 0 / 누락 0.

| 구분 | 현재 질문 ID | 현재 필드 UUID |
|---|---|---|
| contract | `vE2g4D` | `ba2a4aa9-5d40-443d-af30-319654107791` |
| safety | `Kv0OLV` | `574d87eb-d367-4049-aa2e-bdd5d0ae10c4` |
| disclosure | `Lv0VXp` | `8db83b9f-8b76-4719-a8cb-738aec477f13` |
| emergency | `pRV5GB` | `a51d9d97-4183-492b-b047-397fac243f7e` |
| privacy | `1DEOMl` | `5c060e7e-9f5e-44ea-b23d-3f5f8fa92d5b` |
| marketing | `Mv5PLA` | `8e686e64-fc81-4e4a-ab78-189138154cb3` |
| signature | `JX0GLR` | `474d178c-8817-4417-9f1b-572cd89c1c25` |
| signerName | `gY4gL4` | `2dbf2b21-3f62-48ab-8dfb-e4df7f19a1a6` |

위 정보는 API 반환된 **현재 폼 구조의 공개 비인증 식별자**이며, 2026-11-29 당시 양식 버전, Tally signed webhook의 `fields[].key`, 서명 원본 또는 계약 승인 증거로 간주하지 않는다.

추가한 소스:
- `dev-tally-current-question-pins.js` / `.test.js`: 이 8개 ID+UUID를 고정된 DEV 현재 상태로 기록하고, 다음 조회에서 모든 값이 그대로인지 엄격 비교. 다르면 자동 매핑/발급 금지.
- `dev-tally-questions-readonly-check.js`: 기존 현재 질문 조회 결과에 `DEV_CURRENT_QUESTION_PINS_MATCH_READONLY` 여부도 함께 출력. `webhookFieldsMapped:false` 유지.
- `dev-tally-rest-submission-ids-readonly.js` / `.test.js`: Tally REST의 **11월 29일 테스트 제출**만 한 페이지(최대 20건, 12건 예상) GET한 뒤 `responses[].questionId` 존재 여부와 중복/누락을 메모리에서 검사. 고객 정보와 `answer`, 서명 URL, PDF URL, API 키, 제출 ID 원문은 출력/저장하지 않음. 현재 질문 ID와 실제 제출 응답의 questionId 일치 여부만 검사.
- `dev-tally-rest-submission-ids-readonly-check.js`: 일회성 GET CLI. 경로는 고정된 개발용 `OQGrdk`, `filter=completed`, 2026-11-29 한국시간 구간만. 운영용 `PRzER1` 조회 금지.

정확한 REST 형식: Tally 공식 문서 https://developers.tally.so/api-reference/endpoint/forms/submissions/list 에 따르면 제출 레코드의 `responses[].questionId`로 현재 질문 ID와 대조 가능. 단, REST 조회 결과의 존재 여부는 HMAC 검증된 웹훅의 `fields[].key` 구조와 **다른 개념**이며, 서명 이미지는 다운로드하지 않는다.

직전 사용자 PC 전체 1021 PASS 이후 새 합성 테스트 20개 추가. 전체 예상 1041개이며 실제 PC에서 npm.cmd test 통과를 다시 확인하기 전에는 PASS로 표시하지 않는다.

### 로컬 실행 (키 채팅 공유 금지)

```powershell
cd "$HOME\mungtheland-contract-check"
$changes = git status --porcelain
if ($changes) { throw "Git 변경 파일이 있어 중단합니다." }
git fetch origin feature/dev-contract-archive-design
git switch --detach origin/feature/dev-contract-archive-design
cd .\guardian-auth-server
npm.cmd test

$secure = Read-Host 'Tally API Key' -AsSecureString
$p = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $env:MD_DEV_TALLY_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($p)
  node .\dev-tally-questions-readonly-check.js
  node .\dev-tally-rest-submission-ids-readonly-check.js
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p)
  Remove-Item Env:MD_DEV_TALLY_API_KEY -ErrorAction SilentlyContinue
}
```

오류/누락/한 페이지 범위초과/날짜차이는 `NEEDS_REVIEW`와 사유만 표시하며 데이터 수정·고객 계약 승인·요금 부과·발급은 차단. 신규 인프라 비용 0원.

## 2026-12-01 실제 API 12건 질문 매핑 실증 결과

사용자가 DEV 로컬 PC에서 실행한 두 공식 Tally API GET 진단 출력(비개인정보 집계) 확인:

- `GET /forms/OQGrdk/questions`: 질문 **45개**, `DEV_CURRENT_QUESTIONS_OBSERVED_ONLY`, `recognizedQuestionCount:8`, `missingCategories:[]`, 중복·invalid **0**.
- 고정한 질문 8개 모두 현재 API 결과의 questionId 및 UUID와 **정확히 일치**: `DEV_CURRENT_QUESTION_PINS_MATCH_READONLY`, `currentQuestionPinsMatch:true`, `formSchemaDriftPresent:false`.
- 2026-11-29 KST에 완료된 DEV 테스트 제출 `GET /forms/OQGrdk/submissions`: **12건**, 예상 12건, `hasMore:false`, `invalidRecordCount:0`, 질문 세트 누락·중복 **0**.
- 위 12건 각각에서 계약/안전/고지/응급/개인정보/홍보/전자서명/서명자명 질문 **8개 questionId 존재**: 항목별 12/12.
- 모든 12건은 시행일 2026-12-07 이전: `preEffectiveSubmissionCount:12`. 소급 계약 승인 금지.
- API 응답의 `responses[].answer` 본문은 이 보고·채팅·GitHub에 복사하지 않았음. 실제 signed webhook의 `fields[].key`, 이벤트 HMAC, 원본 signature 이미지 파일 바이트·해시, 제출 당시 정확한 약관 원문·개정/게시 이력은 **미검증**.
- 기존 Google Sheets 12건의 필수 동의 TRUE와 시그니처 URL 저장 사실을 독립적으로 확인했지만, **REST 제출 ID 12개와 Sheets Submission ID 12개가 동일 집합인지 직접 조인한 검증은 아직 없음**.

### 이후 우선순위

1. 현재 API 8개 식별자는 **개발용 현재 구조의 스키마 검증 기준**으로만 유지. 실제 지급·발급/서명 완료 근거로 쓰지 않음.
2. 새 비용을 수반하는 인프라 대신 기존 DEV 테스트만 대상으로 개인정보 비노출 방식으로 전자서명 **원본 파일 존재·파일형식·바이트 SHA-256**을 로컬에서 직접 검사할 수 있는지 검토. 이미지 해시가 있다고 해서 제출 당시 계약 전문이 일치하는 증거는 아님.
3. 이후 webhook 서명검증 및 시점별 약관 원문 문제는 별도 처리. 독립된 v1.1 원문·당시 게시 증거가 확인되기 전에는 `REAL_CONTRACT_EVIDENCE_GATE_NOT_CONNECTED` 차단 유지.

**본 결과를 근거로 운영 양식·Tally API·Sheets·Firestore·결제/발급을 수정하지 않았음.** 초기 신규비용 0원.

## 후속: 11월 29일 전자서명 이미지 파일 직접 읽기 전용 검사

실제 Tally API 질문 ID·제출 12건 연결 검증 결과를 바탕으로 **전용 비식별 로컬 메모리 검사** 추가.

- `dev-tally-signature-image-readonly.js`: Tally 공식 REST의 개발용 `OQGrdk`, 2026-11-29 KST 완료된 테스트 12건을 한정해 해당 `JX0GLR` 서명 질문의 `answer` URL만 메모리에서 추출.
- URL을 `https://storage.tally.so/private/...` + 필수 `id`, `accessToken`, `signature` 매개변수의 형태로 검증하고, 링크 중복/타 폼/잘못된 날짜/누락을 모두 거부. URL과 서명 이미지 자체는 GitHub에 저장하지 않음.
- `dev-tally-signature-image-readonly-check.js`: **실행한 사용자 PC**에서만 기존 Tally API 키로 REST GET 1회, 그 답에 포함된 12개 Tally 저장소 링크만 HTTPS GET. 다른 사이트로의 리디렉션은 따르지 않음. 이미지당 최대 3 MiB, PNG/JPEG/WebP 파일의 바이트 매직 검사와 메모리상 SHA-256 계산. **개별 바이트·해시·서명 URL·제출 ID·이름·원본 답변은 출력/파일기록 없음**. 총 검사 수·서로 다른 이미지 해시 개수·형식별 개수만 출력.
- `dev-tally-signature-image-readonly.test.js`: 정상 데이터·다른/악성 호스트·중복·이상한 파일·날짜 이탈·인증 오류·비공개 문자열 유출 방지 등에 대한 신규 합성 테스트 **10개**, 별도 로직 점검 10 PASS.
- **검사 결과는 전자서명 링크에서 실제 이미지 파일을 읽을 수 있다는 사실과 파일 바이트 형식/일시적 체크섬만 증명함.** 서명 진정성, 제출 당시 immutable 원본, 서명자 실명 확인, 당시 계약서 약관 버전, 서명 파일과 Sheets Submission ID의 영구 매핑은 증명하지 않음. 모든 `contractSignedVerified:false`, `paymentEligible:false`, `passIssuable:false` 유지.
- 이번 작업은 GitHub DEV 브랜치 코드/설계 기록만 추가했으며 Tally 폼, 운영 ERP, Sheets, Firestore, GCS, Cloud Run을 수정하지 않음. 신규 인프라 비용 0원.

마지막 사용자 전체 테스트 성공 확인은 1021 PASS. 그 다음 현재 질문 매핑+REST ID 신규 20개, 이미지 파일 10개 = **예상 전체 1051개**, 새 테스트까지 PC 전체 실행하기 전 1051 PASS를 확정하지 않음.

### 사용자 PC에서 0원 읽기 전용 검사

```powershell
cd "$HOME\mungtheland-contract-check"
$changes = git status --porcelain
if ($changes) { throw "작업 트리에 변경 파일이 있어 중단합니다." }
git fetch origin feature/dev-contract-archive-design
git switch --detach origin/feature/dev-contract-archive-design
cd .\guardian-auth-server
npm.cmd test

$secure = Read-Host 'Tally API Key' -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $env:MD_DEV_TALLY_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
  node .\dev-tally-signature-image-readonly-check.js
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
  Remove-Item Env:MD_DEV_TALLY_API_KEY -ErrorAction SilentlyContinue
}
```

출력 `DEV_SIGNATURE_IMAGE_BYTES_OBSERVED_ONLY`는 파일 형식 검증 성공일 뿐 계약 승인이 아님. 비정상 URL이나 파일이면 개별 개인정보를 보여주지 않고 FAIL CLOSED.

공식 참고: https://tally.so/help/electronic-signatures ; https://tally.so/help/create-a-pdf-from-form-responses .

## DEV 서명 파일 링크 추출 실패에 대한 보완 — 2026-12-01

사용자가 테스트한 서명 이미지 검사 출력: `DEV_SIGNATURE_RESPONSE_LINKS_REQUIRE_REVIEW`, `signatureFileBytesReadable:false`, `signatureImageMagicVerified:false`. 이 출력은 이미지 바이트 읽기가 시작되기 전 검증에서 거절되었다는 의미이며 파일이 없거나 손상됐다는 증거는 아니다.

원인 가설: 당시 구현이 `responses[signatureQuestion].answer`를 **URL 문자열 하나**로만 간주했다. 공식 Tally REST 제출 API의 `answer` 자료형은 문자열로 표시하지만 값의 직렬화 형식이 명확히 확정되지 않았고, 공식 Tally 웹훅의 `SIGNATURE` 예시는 `[ {id,name,url,mimeType,size} ]` 파일 객체 배열로 제공한다. 따라서 실제 DEV의 REST 반환 구조가 JSON 직렬화된 객체 배열일 가능성을 고려해야 한다. **실제 응답의 본문 구조는 아직 개인정보 보호상 출력하거나 독립 확인하지 않았으므로 가설을 확정 원인으로 표시하지 않는다.**

수정: `dev-tally-signature-image-readonly.js`에서 다음을 추가했다.
- URL 직접 문자열 외에도 URL을 포함한 **단일 파일 객체**, **단일 파일 객체 배열**, 이 두 구조의 JSON 문자열 직렬화를 지원. 구체적으로 객체의 `url`만 읽고, MIME/파일명/서명 원문은 출력하지 않는다.
- 인식하지 못한 형식이면 서명 URL 원문 대신 **안전한 집계**(`answerShapes`, `signatureResponsesFound`, `acceptedReferences`, `failureClass`, `formattedAnswerSafeUrlCount`)만 반환한다.
- `formattedAnswer`에서 유효한 링크가 보이더라도 `answer`가 불명확하면 **대체 사용하지 않고 차단**한다. 허용 호스트 `storage.tally.so`, HTTPS, `/private/`, `id`·`accessToken`·`signature` 검증, 리디렉션 미추종 유지.
- `dev-tally-signature-image-readonly.test.js`에 객체 배열·JSON 인코딩·형식오류·중복링크·비공개 응답보호 등 **6개** 합성 회귀 테스트 추가. V8 별도 검사 **16개 테스트 성공**. Windows 전체 Node 테스트는 사용자 확인 필요.

전체 테스트 예상: 마지막 확인 1021개 + 이후 기존 질문 pin/REST 테스트 20개 + 이미지 기본 테스트 10개 + 이번 6개 = **1057개**. 해당 숫자는 PC `npm.cmd test`를 실행하기 전의 예상 수이다.

보안 상태: 운영용 `PRzER1`에 접근하지 않았고 DEV 양식·고객 제출·Sheets 수정하지 않았음. API 키, 서명 파일 링크, 제출 ID, 이름, 서명 바이트, 해시 원문을 문서·GitHub에 업로드하지 않음. 신규 인프라 비용 0원. 미검증 실계약 승인·결제·이용권 발급 차단.

실행:
```powershell
cd "$HOME\mungtheland-contract-check"
$changes = git status --porcelain
if ($changes) { throw "Git 작업 폴더에 변경이 있어 중단합니다." }
git fetch origin feature/dev-contract-archive-design
git switch --detach origin/feature/dev-contract-archive-design
cd .\guardian-auth-server
npm.cmd test

$secure = Read-Host 'Tally API Key' -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $env:MD_DEV_TALLY_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
  node .\dev-tally-signature-image-readonly-check.js
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
  Remove-Item Env:MD_DEV_TALLY_API_KEY -ErrorAction SilentlyContinue
}
```

Sources: https://developers.tally.so/api-reference/endpoint/forms/submissions/list and https://tally.so/help/webhooks .

## 2026-12-01 DEV 서명 이미지 12건 실제 읽기 결과 및 중복 해시 분석 보완

사용자 PC의 실제 실행 결과:

- `reason:DEV_SIGNATURE_IMAGE_BYTES_OBSERVED_ONLY` / `signatureFileBytesReadable:true` / `signatureImageMagicVerified:true`.
- `inspectedImageCount:12`, `observedMimeCounts.png:12` (JPEG/WebP 0), `filesWritten:0`.
- `distinctImageHashCount:10`: 12개 파일 중 바이트가 완전히 같은 이미지의 **추가 출현 횟수는 합계 2회**. 그러나 이 집계만으로 '2개 쌍이 반복됐는지' 또는 '1개 이미지가 3회 등장했는지'는 알 수 없음.
- 이미지 시작 바이트 형식이 PNG와 일치한다는 **매직 바이트 검사만 수행**한 상태. 완전한 PNG 디코딩·화상 내용 진위·손글씨 내용 분석은 수행하지 않음.
- **개발용 테스트 12건 전부 2026-11-29 KST 제출이며 계약서 시행일 2026-12-07 이전**. 실제 유효 계약 승인 근거 아님.

이번 보완 코드:

- `dev-tally-signature-image-readonly.js`에서 SHA-256 해시를 메모리 내 빈도 지도로 집계하도록 수정. 출력은 `duplicateImageGroupCount`, `duplicateImageExtraFileCount`, `duplicateImageGroupSizes`(중복 그룹 크기별 그룹 수), `duplicateImageContentRequiresManualReview`만 포함. 누가 제출했는지·어떤 URL인지·해시 원문·원본 이미지는 미출력.
- 추가 중복 감지 테스트 **3개**: 12건/10개 해시가 2+2 쌍과 3회 중복인 경우 구분하고, 모두 유일한 경우는 경고를 내지 않음. 합성 로직 테스트 별도 **19 PASS, 0 FAIL**. Windows PC 전체 테스트는 재실행 전.
- 기존 사용자 PC 전체 마지막 확인은 **1021 PASS**. 그 이후의 새 테스트 20+10+6+3개를 합한 전체 예상은 **1060개**. 사용자가 `npm.cmd test`로 확인하기 전 1060 PASS로 표기하지 않음.

다음 조치: 같은 스크립트 재실행으로 중복 형태 집계 확인. 두 쌍인지 하나의 세 번 반복인지 구분하더라도 **일부 반복은 테스트 과정에서 정상적인 재서명/재사용으로 나타날 수 있으므로 자동 실패 처리나 계약 승인 처리 모두 하지 않음**. 이후 REST 제출 ↔ Google Sheets 제출 식별자 집합 연결 검증, 전자서명 보존 시점·게시 계약서 원문 기록 및 인증된 웹훅 검증이 여전히 필요.

보안/비용: 사용자 개인 PC에서 DEV 양식 `OQGrdk`만 GET. 운영용 `PRzER1` 수정하지 않음. 이름·서명 이미지·API 키·signed URL·개별 SHA-256 값·제출 ID 미저장/미출력. 신규 인프라 비용 0원. 계약·결제·이용권 발급 차단 유지.

### 신규 중복 집계 확인용 로컬 실행

```powershell
cd "$HOME\mungtheland-contract-check"
$changes = git status --porcelain
if ($changes) { throw "Git 변경 파일이 있으므로 중단합니다." }
git fetch origin feature/dev-contract-archive-design
git switch --detach origin/feature/dev-contract-archive-design
cd .\guardian-auth-server
npm.cmd test
$secure = Read-Host 'Tally API Key' -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $env:MD_DEV_TALLY_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
  node .\dev-tally-signature-image-readonly-check.js
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
  Remove-Item Env:MD_DEV_TALLY_API_KEY -ErrorAction SilentlyContinue
}
```


## 2026-12-01 실제 서명 해시 중복 패턴 확정 및 REST↔Sheets 제출 ID 대조 준비

실제 사용자 PC 결과: `DEV_SIGNATURE_IMAGE_BYTES_OBSERVED_ONLY`, 총 12건 PNG 매직 바이트 확인, 고유 해시 10개, `duplicateImageGroupCount:1`, `duplicateImageExtraFileCount:2`, `duplicateImageGroupSizes:{"3":1}`. 즉 **서명 이미지 하나가 3회 동일한 바이트로 나타나고 다른 9개는 각 1회**. 누가/왜 중복 사용했는지는 이 숫자로 확인할 수 없으며 수기 테스트 중 재사용된 것일 수 있음. 실계약 승인 금지.

새 DEV 로컬 도구:
- `dev-tally-rest-sheets-id-join-readonly.js`: 개발 Google Sheets `시트1!A2:A13`에 있는 **Submission ID 12개만** 사용자가 PC 클립보드로 복사해 준 데이터를 받아 Tally API의 2026-11-29 완료된 개발용 12건 제출 ID와 집합 일치를 메모리에서 대조. ID와 이름/서명 링크/서명 이미지/원본 응답은 미출력.
- `dev-tally-rest-sheets-id-join-readonly-check.js`: 클립보드 문자열을 표준입력으로만 받아 **API GET /forms/OQGrdk/submissions 1회** 호출. 파일 생성/수정 없음.
- `dev-tally-rest-sheets-id-join-readonly.test.js`: 집합 일치, 중복, 날짜 변경, 타 폼/헤더 포함, 네트워크/인증 오류 신규 합성 테스트 **10개**, 별도 V8 검사 10 PASS. Windows 전체 테스트는 사용자 확인 필요.
- 클립보드로 복사한 시트 ID는 독립된 authenticated Sheets API 데이터가 아니므로 `sheetSourceAuthenticated:false` 유지. **ID 집합 일치만으로 계약·서명 무결성·당시 계약 원문 검증되었다고 간주하지 않음.**

### 사용자 PC 실행

먼저 아래 명령 전체를 ChatGPT에서 복사해 PowerShell에 실행. Tally 키 프롬프트에서 키 숨김 입력. `복사한 후 Enter` 메시지가 나오면 브라우저의 개발 Google Sheets `https://docs.google.com/spreadsheets/d/1E0HjSRuAkiX1MNJBCllhewOH1kJ8pxHRHbVpccBFHnk/`에서 시트1의 `A2:A13` 선택해 **12칸만 Ctrl+C**, PowerShell로 돌아가 Enter. A1 헤더/옆 열 제외. 끝나면 클립보드 지움.

```powershell
cd "$HOME\mungtheland-contract-check"
$changes = git status --porcelain
if ($changes) { throw "Git 변경 파일이 있어 중단합니다." }
git fetch origin feature/dev-contract-archive-design
git switch --detach origin/feature/dev-contract-archive-design
cd .\guardian-auth-server
npm.cmd test

$secure = Read-Host "Tally API Key" -AsSecureString
$p = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $env:MD_DEV_TALLY_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($p)
  Read-Host "개발용 Google Sheets 시트1의 A2:A13만 복사한 후 Enter"
  Get-Clipboard -Raw | node .\dev-tally-rest-sheets-id-join-readonly-check.js
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p)
  Remove-Item Env:MD_DEV_TALLY_API_KEY -ErrorAction SilentlyContinue
  Set-Clipboard -Value ' '  # Windows PowerShell은 빈 문자열을 거부할 수 있으므로 공백 한 글자로 덮어쓰기
}
```

정상일 때 `DEV_SHEET_REST_ID_SETS_MATCH_UNAUTHENTICATED_SHEET_COPY`, `matchedIdCount:12`, `submittedIdSetsEqual:true`이나 `sheetSourceAuthenticated:false`, `contractSignedVerified:false` 유지.

사용자 PC에서 마지막 확정 전체 1021 PASS 이후 신규 테스트 20+10+6+3+10 = **예상 1070개**, 1070 PASS 확정 전 전체 실행 필요.

초기 신규비용 0원, 운영용 `PRzER1` 및 DEV 양식/Sheets 원본/ERP 불변.

## 2026-12-01 실제 제출 ID 전체 12/12 일치 및 PowerShell 클립보드 정리 오류

사용자가 로컬 PC에서 `dev-tally-rest-sheets-id-join-readonly-check.js` 실행 성공:
- `reason:DEV_SHEET_REST_ID_SETS_MATCH_UNAUTHENTICATED_SHEET_COPY`, `submittedIdSetsEqual:true`, `apiSubmissionIdsValidated:true`.
- `clipboardIdCount:12`, `restIdCount:12`, `matchedIdCount:12`, `missingFromTallyCount:0`, `missingFromClipboardCount:0`.
- 이 결과는 **복사된 Sheets A2:A13과 인증된 DEV REST API의 ID 집합 일치**만 증명하며, `sheetSourceAuthenticated:false`, `webhookHmacVerified:false`, `originalSignedContractArchived:false`, `contractSignedVerified:false`, `paymentEligible:false` 유지.
- 후속 `Set-Clipboard -Value ''` 명령에서 Windows PowerShell이 ArgumentNullException을 출력함. **ID 집합 대조 자체는 이미 성공하여 영향 없음.** 클립보드에 식별자가 남았을 수 있으므로 `Set-Clipboard -Value ' '`로 내용 덮어쓰기.
- 일부 제출 ID가 콘솔 프롬프트에 붙여넣어져 명령어 오류로 표시됨. **제출 ID를 PowerShell 명령으로 실행하지 말 것.** 붙여넣기가 진행 중이면 Ctrl+C로 중단. 다음 테스트에서 '복사하고 Enter'의 뜻은 터미널에서 Ctrl+V가 아니라 브라우저의 시트 범위를 Ctrl+C로 복사하고 터미널에는 Enter만 누른다는 뜻임.
- 이 결과나 오류는 운영용 Tally, DEV 시트, ERP 데이터를 변경하지 않았음. 신규 인프라 비용 0원.

**재검사 불필요**. 후속 실계약 증거 연결 단계에서는 승인된 원문·제출시점의 약관/전자서명 링크·독립된 웹훅 서명 검증이 여전히 필요. 2026-11-29 테스트 12건을 2026-12-07 이후 서명한 계약으로 승격하지 않음.

## 제출 당시 계약서 원문 연결 — 2026-12-01 우선 진행

2026-11-29 테스트 제출 12건과 Google Sheets 제출 ID 집합 일치(12/12), 질문 ID 매핑(8/8), 서명 이미지 바이트 PNG(12/12) 확인 완료. 단, 전자서명 이미지 동일 바이트가 세 테스트 응답에서 재사용되는 중복 그룹 1개 확인. **당시 어떤 계약 전문을 봤는지**는 미입증. `REAL_CONTRACT_EVIDENCE_GATE_NOT_CONNECTED` 유지.

### 1. 기간 제한된 Tally 자체 버전 기록 확인이 최우선

Tally 공식 안내 https://tally.so/help/form-version-history 에 따르면 무료 플랜은 **7일간** 버전 기록을 볼 수 있고, 해당 버전에는 텍스트·질문·분기 조건·레이아웃 등이 포함된다. 2026-12-01 현재 **11월 29일 버전이 남아 있을 가능성**이 있으므로 즉시 개발용 Tally `OQGrdk` 편집기 → 우측 상단 **Version history**를 열어 11월 29일 전후 저장 버전의 유무, 타임스탬프, 본문을 **미리보기만** 해야 한다. **Restore, Publish 또는 양식 저장/변경 금지.** 운영용 `PRzER1`은 열거나 수정하지 않음.

주의: 버전은 양식 블록 변경 후 최소 5분 경과 조건에 따라 생성되며 5분 이내 추가 변경은 기존 버전에 반영될 수 있음. 또한 기록된 편집 버전과 당시 **게시된 버전**은 같다는 보장이 없고, 제출 이벤트·웹훅이 기록에 포함되는 것도 아님. 따라서 버전 미리보기를 확보해도 개별 제출에서 표시됐다는 확증은 별도 필요. 계약 v1.1 승인된 원문/시행일 2026-12-07은 여전히 출처 원본 검증 필요. 11월 29일 테스트를 12월 7일 시행 계약으로 소급 승인 금지.

### 2. 현재 DEV 양식 블록 해시 조회 기능 추가

- `dev-tally-current-terms-block-digest.js`: 공식 `GET /forms/OQGrdk` 응답의 **현재** `blocks` 배열 전체를 정렬 키 JSON으로 정규화하고 SHA-256을 계산. 전체 정적 블록을 포함하므로 이는 '계약 전문만의 해시'가 아니라 **현재 폼 블록 구조·본문 스냅샷의 해시**임. HTML/텍스트 원문, 사용자 응답, API 키, 서명 URL은 출력/저장하지 않음.
- 동시에 현재 HTML/텍스트에서 발견되는 조항 번호(추정), 버전 1.0·1.1 표기(추정), 시행일 2026-12-07 문자열 표시 여부만 **참고 힌트**로 비식별 집계. '제1조부터 제8조까지 동의'와 같이 범위로만 표현된 안내 문구는 실제 8개 조항이 있는 것으로 세지 않도록 조정.
- `dev-tally-current-terms-block-digest-check.js`: PC에서 단 1회의 고정 `GET /forms/OQGrdk` 호출만 수행. 8MiB 이상 응답/타 폼/잘못된 블록 UUID를 거부. 로컬 파일이나 DB 쓰기 없음.
- `dev-tally-current-terms-block-digest.test.js`: 합성 테스트 신규 12개. 별도 V8 테스트 12 PASS(키순서 불변, 조항 변경 시 해시 바뀜, 타 양식/잘못된 블록 차단, 개인정보 비노출, 과거 약관 검증 차단 포함). Windows 전체 Node 테스트는 사용자 PC 검증 필요.
- 모든 결과는 `status:NEEDS_REVIEW`, `historicalPublishedRevisionVerified:false`, `displayedTermsAtSubmissionVerified:false`, `termsEffectiveAtSubmission:false`, `contractSignedVerified:false`, `paymentEligible:false`, `passIssuable:false`를 유지.

사용자 PC는 지난번 총 1021 PASS 확인 후 신규 20+10+6+3+10+12개가 추가됐으므로 **전체 예상 1082개**. 아직 신규 전체 Node 실행은 확인되지 않아 이 수치는 PASS 확정이 아니다.

### 현재 DEV 양식 블록 해시 안전 확인 (버전 기록 확인 후)

```powershell
cd "$HOME\mungtheland-contract-check"
$changes = git status --porcelain
if ($changes) { throw "Git 변경 파일이 있어 중단합니다." }
git fetch origin feature/dev-contract-archive-design
git switch --detach origin/feature/dev-contract-archive-design
cd .\guardian-auth-server
npm.cmd test
if ($LASTEXITCODE -ne 0) { throw "테스트 실패로 중단합니다." }

$secure = Read-Host "Tally API Key" -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $env:MD_DEV_TALLY_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
  node .\dev-tally-current-terms-block-digest-check.js
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
  Remove-Item Env:MD_DEV_TALLY_API_KEY -ErrorAction SilentlyContinue
}
```

기록한 SHA-256은 진단용으로서 나중에 같은 **현재** 블록 내용인지 비교할 수 있지만, 과거 서명 당시 게시·노출 사실을 보증하지 않는다. 별도의 Tally 서명 웹훅 HMAC·수신시각·일련번호 보존 및 원문 증거 프로세스가 아직 없으므로 실계약 자동 승인과 배포 금지.

근거: https://tally.so/help/form-version-history ; https://developers.tally.so/api-reference/endpoint/forms/get .


## 2026-12-01 Tally DEV 11월 29일 버전 기록·계약서 화면 직접 확인

사용자가 Tally Version history의 화면과 계약서 원문 화면 4장을 제공함.

- **버전 기록 화면**: Current version `Nov 29, 02:02 PM`와 `1 autosave version — Nov 29, 02:02 PM`.
- **개발용 양식**: `[개발 테스트 전용] 멍더랜드 입소 신청 및 이용계약서`.
- **계약서 본문 제목**: `멍더랜드 이용계약 및 필수 동의` 및 `멍더랜드 이용계약서 | 버전 1.0 | 시행일 2026.12.07`.
- 사용자 제공 캡처에서 제1조(서비스 및 안전관리), 제2조(입소 조건 및 보호자 고지 의무), 제3조(물림사고 및 손해배상), 제4조(건강관리 및 응급상황), 제5조(이용 제한 및 계약 종료), 제6조(이용요금 및 환불), 제7조(위탁 종료 후 미인수), 제8조(기타)가 표시됨. 제8조 ③ 계약 종료일로부터 2년간 계약서 보관 조항도 보임.
- **현재 화면의 버전은 1.0이지 1.1이 아님.** 시행일 2026-12-07 이전인 2026-11-29의 TEST 12건을 사후 정식 계약으로 승인할 수 없음.

### 화면 원본 보존

사용자가 업로드한 WebP 4장을 다운로드 가능한 ZIP로 묶고 원본 각각의 SHA-256 해시를 포함한 manifest.json을 제공함. 원본 스크린샷은 GitHub에 업로드하지 않았음. 해시는 채팅 업로드 바이트의 재확인 목적이며 **Tally가 인증한 시각이나 실제 게시·표시의 독립적인 증거가 아님**.

- version history 화면 SHA-256 `41e7295e49353aae5f10571caa154d2738cbcf3c8de6e15267ffc0f23b1b7efc`
- 이용계약서 제1~5조 SHA-256 `2d67ef4b40aac66a0e3fb96f9e076d52eb4ff2a5316026d0105dbbafa13954f5`
- 이용계약서 제6~8조 SHA-256 `5def32e35d4f8c9ad6d6c4eeb4b852eaa9f57a16f1ca614bb6b0edd6bbba7746`
- 개발 테스트 양식 제목 SHA-256 `2d165820b17ff8272ed1e784673e1da77775db830598318cef9b4707a820853b`
- 로컬 ZIP SHA-256 `1cb372e106c25220010b35ffe24ff64a417b33df3f4335fea54b715844e1d37a`

Tally 공식 도움말 https://tally.so/help/form-version-history : 자동 저장 버전은 양식의 텍스트·질문/설정 등을 포함하고, 제출은 포함하지 않으며, 이미 게시된 양식은 복원만으로 라이브 버전이 갱신되지 않고 Publish가 별도로 필요함. 따라서 **자동 저장 버전의 2026-11-29 14:02가 바로 제출자에게 실제 게시된 버전이라는 주장 금지**.

### 추가 DEV 제출시각 비교 구현

신규 `dev-tally-version-submission-time-readonly.js`, `.test.js`, `-check.js`: 인증된 현재 Tally DEV REST 2026-11-29 완료 제출 12건의 submittedAt을 11월29일 `14:02` 한국 시간이라고 **가정**한 버전 기록 시각과 대조하여 `beforeVersionMinute`, `withinVersionMinute`, `afterVersionMinute` 건수만 집계. 원본 제출 ID·실제 시간·이름·서명 URL은 미출력.

- 화면 UI의 타임존, Tally의 실제 라이브 게시 시각, 제출당시 보였던 계약서/동의 원문 등은 전혀 확정하지 않으며 모든 결과 `NEEDS_REVIEW`, `contractSignedVerified:false`, `paymentEligible:false`, `passIssuable:false`, `deploymentAllowed:false` 유지.
- 신규 합성 테스트 10개 별도 V8 점검 10 PASS. Windows PC 전체 Node 테스트는 미확인. 최초 PC 확정 1021개 이후 추가된 테스트: 양식 목록 9, 질문 핀 8, REST 제출 ID 12, 서명 이미지 19, Sheets 조인 10, 현재 블록 해시 12, 버전 시간대 10 = 총 80개. **예상 전체 1101개**(PC 실행 전 미확정). 이전 섹션의 일부 중간 예상치(1030/1041/1051/1070/1082)는 추가된 양식 목록 테스트 9개를 누락해 낮게 적힌 수치이며 결과 실패가 아님.

### PC 실행

```powershell
cd "$HOME\mungtheland-contract-check"
$changes = git status --porcelain
if ($changes) { throw "Git 변경 파일이 있어 중단합니다." }
git fetch origin feature/dev-contract-archive-design
git switch --detach origin/feature/dev-contract-archive-design
cd .\guardian-auth-server
npm.cmd test
if ($LASTEXITCODE -ne 0) { throw "테스트 실패로 중단합니다." }
$secure = Read-Host 'Tally API Key' -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $env:MD_DEV_TALLY_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
  node .\dev-tally-version-submission-time-readonly-check.js
  node .\dev-tally-current-terms-block-digest-check.js
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
  Remove-Item Env:MD_DEV_TALLY_API_KEY -ErrorAction SilentlyContinue
}
```

본 단계는 비용 0원, 실제 Tally·Sheets 수정 0건, 운영용 `PRzER1` 무접촉, 실계약 승인·결제·발급 차단 유지.

## 2026-12-01 실제 제출/계약 기록 시각 실증과 텍스트 분석 코드 교정

실제 사용자 PC 로컬 진단 결과:

- `DEV_VERSION_TIME_COMPARISON_ONLY`: `completedDevSubmissionCount:12`, `beforeVersionMinute:0`, `withinVersionMinute:0`, `afterVersionMinute:12`. 11월 29일 14:02 KST로 가정한 버전 시간보다 12건 전부 나중에 제출. 버전 화면의 타임존과 **실제 Publish 시점**은 미인증.
- `DEV_CURRENT_FORM_BLOCKS_DIGEST_ONLY`: 현재 DEV `OQGrdk` GET의 블록 수 **150개**. `currentFormUpdatedAt:2026-11-29T05:02:26.000Z` = **2026-11-29 14:02:26 KST**. 사용자 화면의 11월29일 오후 2:02 버전 시간과 분 단위 일치. 이 `updatedAt`은 현재 양식 메타데이터로, Publish 시각 또는 submitted terms 증거가 아님.
- 현재 블록 SHA-256 `18e124a7d0a5ad225da9d862320b3cc9b7ce13ee7daa021d08b11c61e69e19b3`; **폼 블록 전체의 해시**이며 전자서명 또는 계약서 전문만의 해시가 아님.
- 당시 분석 코드의 `possibleClauseNumbers:[]`, `currentVersionTextHints:[]`, `expectedEffectiveDateMentionedInText:false`가 나왔지만, 사용자가 Tally 버전 화면에서 명백히 제1~8조/버전1.0/시행일2026.12.07을 확인했으므로 **양식에 본문이 없다는 결론 금지**. 진단 코드가 HTML 분리 태그와 문자참조를 놓쳤을 가능성.

### 수정 사항

- 공식 Tally 블록 스키마 문서 https://developers.tally.so/blocks-reference/text 확인: `TEXT` 블록의 `payload.html`에 리치 텍스트 제공.
- `dev-tally-current-terms-block-digest.js`를 보강해 인라인 `<span>`/`<strong>`로 `제1조`·버전 표기가 분리되더라도 문자 단위로 이어서 인식; 문단·줄바꿈만 구분. 한국어 숫자/문자 HTML entities (`&#...;`, `&#x...;`)를 디코딩. 계약 동의 문구의 `제1조부터 제8조까지`가 실제 조항 8개를 의미한다고 자동 추정하지 않음.
- `textBlockCount`, `textBlockHtmlStringCount`, `staticHtmlFieldCount`, `totalStaticHtmlChars`, `staticHtmlNumericEntityCount` 등 원문/이름/서명 URL 없이 **비식별 구조 집계만 추가**. 여전히 모든 텍스트 표지는 `textMarkersAreHeuristicOnly:true`이고, 원문/HTML 미출력.
- 신규 회귀 테스트 **5개 추가**, 기존 12개와 함께 총 **17/17 합성 테스트 PASS** 별도 V8 확인. Windows PC 전체 테스트 미확인.
- 기존 예상 전체 1101개 + 신규 5개 = **예상 1106개**. 이전 사용자 PC 확정 전체 실행은 1021 PASS. 테스트 추정 수치와 합성 점검은 전체 PC 성공의 대체가 아님.

사용자 PC 최신 코드 재확인:

```powershell
cd "$HOME\mungtheland-contract-check"
$changes = git status --porcelain
if ($changes) { throw "Git 변경 파일이 있어 중단합니다." }
git fetch origin feature/dev-contract-archive-design
git switch --detach origin/feature/dev-contract-archive-design
cd .\guardian-auth-server
node --test .\dev-tally-current-terms-block-digest.test.js
if ($LASTEXITCODE -ne 0) { throw "단위 테스트 실패" }
$secure = Read-Host 'Tally API Key' -AsSecureString
$p = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $env:MD_DEV_TALLY_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($p)
  node .\dev-tally-current-terms-block-digest-check.js
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p)
  Remove-Item Env:MD_DEV_TALLY_API_KEY -ErrorAction SilentlyContinue
}
```

실제 결과에서 `TEXT` 블록 개수/HTML 문자열 개수와 조항/버전 힌트를 비교. 힌트가 계속 비면, 저장소의 raw HTML을 채팅/GitHub로 덤프하지 말고 공개 API의 키/종류/길이만 로컬 검사하여 필요한 구조 판별 수정. **향후 서명시점 계약 원문·게시 사실·HMAC 이벤트를 검증하기 전 ERP 승인/결제/발급/배포 차단 유지.** 운영용 Tally `PRzER1` 무수정, 비용 0원.

## 2026-12-01 실제 DEV TEXT 블록은 있으나 payload.html이 없는 문제 — 구조 진단

사용자 PC 실제 `GET /forms/OQGrdk` 진단 후 결과:
- 폼 블록 수 `150`, 동일 SHA-256 `18e124a7d0a5ad225da9d862320b3cc9b7ce13ee7daa021d08b11c61e69e19b3` 유지, updatedAt `2026-11-29T05:02:26.000Z` 변동 없음.
- `textBlockCount:16`인데 `textBlockHtmlStringCount:0`, `staticHtmlFieldCount:0`, `otherTextFieldsCount:1`, `totalStaticHtmlChars:0`.
- `possibleClauseNumbers:[]`, 버전 문구 없음, 시행일 표기 없음은 **분석기 데이터 경로 불일치의 결과일 수 있으며, 계약서 전문이 없다는 증거가 아님**. 사용자 캡처에서 해당 전문이 실제로 보임.
- Tally 공식 TEXT API 문서 https://developers.tally.so/blocks-reference/text 의 `payload.html`과 실측 반환이 다르므로 실제 **응답 구조를 확인하는 것이 우선**. 계약서 원문이나 API 응답 전체를 채팅/GitHub/로그로 복사하면 안 됨.

작업: `dev-tally-text-payload-shape-readonly.js`, `.test.js`, `-check.js` 추가.
- 기존 DEV 현재 폼 GET을 고정하여 **TEXT 블록 16개의 알려진 속성 이름의 존재 빈도, 자료형, 중첩 경로, HTML 문자열의 존재 건수만 집계**. 모든 표준 계약 문구·블록 값·사용자 응답·서명/파일 URL·개별 블록 UUID·API 키 및 임의 속성 이름 **미출력**.
- 알려지지 않은 필드는 이름 대신 개수만 보고, 최대 중첩 깊이·배열 항목 수·응답 크기 제한 적용.
- 우회하거나 다른 Tally 폼으로 자동 재시도하지 않고 `OQGrdk`만 GET. Tally/Sheets/ERP에 PATCH/POST/DELETE 호출 없음.
- 합성 테스트 신규 10개 별도 V8 테스트 **10/10 PASS**, Windows 사용자 PC의 전체 Node 테스트는 미확인.
- 지난번 전체 예상 1106건 + 신규 10개 = **예상 1116개**, PC에서 확인 전 확정 수 아님.

실행:
```powershell
cd "$HOME\mungtheland-contract-check"
$changes = git status --porcelain
if ($changes) { throw '작업 트리에 변경 파일이 있어 중단합니다.' }
git fetch origin feature/dev-contract-archive-design
git switch --detach origin/feature/dev-contract-archive-design
cd .\guardian-auth-server
node --test .\dev-tally-text-payload-shape-readonly.test.js
if ($LASTEXITCODE -ne 0) { throw '단위 테스트 실패' }
$secure = Read-Host 'Tally API Key' -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $env:MD_DEV_TALLY_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
  node .\dev-tally-text-payload-shape-readonly-check.js
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
  Remove-Item Env:MD_DEV_TALLY_API_KEY -ErrorAction SilentlyContinue
}
```

출력이 원문이 아닌 키/형식 집계만 포함하더라도 고객 계약 체결 승인 근거는 아님. `contractSignedVerified:false`, `paymentEligible:false`, `passIssuable:false`, `deploymentAllowed:false` 유지.


## 2026-12-01 실제 TEXT 블록 미확인 속성 16개의 구조 해석 보강

사용자 PC에서 인증된 DEV GET /forms/OQGrdk의 TEXT 블록 실제 구조 집계:

- `currentTextBlockStructureObserved:true`, `textBlockCount:16`, `invalidTextBlockCount:0`, `payloadRootKinds.object:16`.
- `payloadFieldPresence:{}`, `unknownPayloadFieldInstances:16`, `knownNestedPathKinds:{}`. TEXT 16개 각 payload에 **인식하지 못한 속성 1개가 있다는 뜻**. 서명·제출 정보나 실제 계약서 내용의 부재를 뜻하지 않음.
- 실제 양식 블록 150개의 SHA-256은 전날 검증과 동일. 제출 시각 12건 전부 2026-11-29 14:02 버전 기록 이후. Tally 게시 이력/제출 시 원문은 여전히 미검증.

공식 Tally docs https://developers.tally.so/blocks-reference/text 는 payload.html을 예시로 주지만, 일부 실제 API 사례에 `payload.safeHTMLSchema`가 쓰이는 것으로 확인됨(참고: https://vanetools.com/skills/tally-64a1f2 및 https://academy.mobayilo.com/learn/web-development/debugging-third-party-apis). **이번 DEV 반환에서 해당 키가 실제 있는지는 재조회 전까지 가설**.

DEV-only 소스 수정:

- `dev-tally-text-payload-shape-readonly.js`: 비노출 허용 키 목록에 `safeHTMLSchema` 추가. 재조회 결과의 `payloadFieldPresence.safeHTMLSchema`와 `knownNestedPathKinds`를 원문 없이 출력.
- `dev-tally-current-terms-block-digest.js`: 정적인 TEXT/TITLE/HEADING 페이로드의 `safeHTMLSchema` 배열을 `[visibleText, formatting]` 튜플로 제한적으로 해석하고 `visibleText`만 연결. 이때 태그/링크 속성/고객 응답 원문은 사용하지 않음. 조항 제1~8, 버전 1.0·1.1, 시행일 2026.12.07을 **참고 힌트**로만 판독. malformed/oversized schema면 인식 거부 및 무조건 fail-closed.
- HTML 이외에 `safeHtmlSchemaBlockCount`, `safeHtmlSchemaRunCount`, `safeHtmlSchemaTextCharacters`, `safeHtmlSchemaInvalidCount` 비식별 집계 추가. 기존 SHA-256은 변경 없이 동일 계산(모든 폼 블록 기준).
- 현재 계약 원문·출판/노출·웹훅 HMAC·서명 실계약 검증 상태는 계속 false, 실제 운영 승인/결제/이용권/배포 차단 유지.
- 신규 회귀 테스트 6개, 기존 해당 두 모듈 합성 테스트 포함 **33개 V8 자체 점검 PASS 0 FAIL**. Windows 사용자 PC 전체 Node 테스트는 아직 실행 확인 전. 예상 전체 테스트는 1122개(이전 예상 1116+6, 아직 확정 아님).

### 사용자 PC 재확인

```powershell
cd "$HOME\mungtheland-contract-check"
$changes = git status --porcelain
if ($changes) { throw 'Git 변경 파일이 있어 중단합니다.' }
git fetch origin feature/dev-contract-archive-design
git switch --detach origin/feature/dev-contract-archive-design
cd .\guardian-auth-server
node --test .\dev-tally-text-payload-shape-readonly.test.js .\dev-tally-current-terms-block-digest.test.js
if ($LASTEXITCODE -ne 0) { throw '단위 테스트 실패로 중단합니다.' }
$secure = Read-Host 'Tally API Key' -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $env:MD_DEV_TALLY_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
  node .\dev-tally-text-payload-shape-readonly-check.js
  node .\dev-tally-current-terms-block-digest-check.js
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
  Remove-Item Env:MD_DEV_TALLY_API_KEY -ErrorAction SilentlyContinue
}
```

결과에서 `safeHTMLSchema` 필드가 발견됐는지 확인 후 현재 약관 힌트 판독. 문구가 8조 모두 확인되더라도 2026-11-29 제출 12건의 계약 유효성/당시 표시 여부를 소급 승인하지 않음. 운영용 `PRzER1` 무수정·신규비용 0원.

## 2026-12-01 실제 safeHTMLSchema 중첩 구조 발견 및 파서 수정

사용자 PC 실제 진단:

- `DEV_CURRENT_TEXT_BLOCK_STRUCTURE_ONLY`: TEXT 16개, TEXT 모두 `safeHTMLSchema` 사용 16/16, payload root 16개 모두 객체, unknown 필드 0.
- 중첩 형식: `payload.safeHTMLSchema#array:16`, 총 첫 단계 원소 57개, 하위 배열 및 문자열이 다중 깊이에 분포. `maxPayloadDepthCapped:26`인 이유는 기존 구조 진단이 깊이 4 이상을 인식하지 못했기 때문. 이것은 양식 오류 26건이라는 뜻이 아님.
- `DEV_CURRENT_FORM_BLOCKS_DIGEST_ONLY`: 폼 블록 150개, SHA-256 `18e124a7d0a5ad225da9d862320b3cc9b7ce13ee7daa021d08b11c61e69e19b3` 유지. 버전 `1.0`, 시행일 `2026.12.07` 힌트 검출. 제1~8조 자동 인식은 이전 파서에서 누락.
- 기존 `safeHtmlSchemaBlockCount:60`은 **TEXT 전용이 아니라 TEXT+TITLE 등 표시용 블록 전부의 파싱 성공 수**. `safeHtmlSchemaInvalidCount:6` 역시 표시용 블록에서 기존 파서가 해석하지 못한 중첩 구조 6건으로, 실제 계약 오류 6건이 아님.

GitHub DEV 브랜치 변경:

- `dev-tally-current-terms-block-digest.js`의 `safeHtmlSchemaVisibleText`를 단순 `[text, format]` 전용 파서에서 **최대 12단계 깊이의 중첩 배열 컨테이너**까지 읽는 형태로 변경. 텍스트 튜플은 **첫 번째 보이는 문자열만 사용**하고 두 번째 이후 서식 메타데이터/URL/속성값은 무조건 제외. 전체 노드/문자 개수 상한 및 형식 위반 시 조항 인식 거부.
- `safeHtmlSchemaTextBlockCount`, `safeHtmlSchemaTextBlockInvalidCount`, `safeHtmlSchemaNestedContainerCount`, `safeHtmlSchemaMaxDepth` 신설. 기존 `safeHtmlSchemaBlockCount`는 전체 표시용 블록 집계로 유지해 과거 출력과 호환.
- 표제용 HEADING1/HEADING2/HEADING3 타입도 정적 콘텐츠 후보에 포함. 임의 응답/서명 이미지 또는 운영용 양식은 조회하지 않음.
- 합성 테스트 6개 추가: 중첩된 8조, 서식 속성의 가짜 조항 오탐 방지, TEXT/전체 구분, 지나치게 깊은 트리 차단, 해시 안정성, HEADING1 인식. 해당 모듈 **27/27 합성 테스트 통과(별도 V8)**. Windows PC 전체 Node 테스트는 사용자 재확인 전.
- 마지막 문서의 예상 전체 테스트 1122개 + 이번 6개 = **예상 1128개**. 실제 전체 PASS 여부는 Windows `npm.cmd test`로만 확정.

검증의 의미: 현재 GET `/forms/OQGrdk`의 **정적 블록 구조와 참고 문구를 읽는 분석 코드**를 수정한 것임. 이번 파서 변경은 폼 블록 자체를 변경하지 않으므로 이전 SHA-256이 그대로여야 함. 설령 제1~8조 힌트가 8개 모두 검출되어도 **제출시점의 게시/표시 원문, 웹훅 HMAC, 불변 저장 증거는 아직 미검증**이고 11/29 테스트는 시행일 12/07 이전이므로 정식 계약 승인 금지.

로컬 안전 실행:

```powershell
cd "$HOME\mungtheland-contract-check"
$changes = git status --porcelain
if ($changes) { throw 'Git 변경 파일이 있어 중단합니다.' }
git fetch origin feature/dev-contract-archive-design
git switch --detach origin/feature/dev-contract-archive-design
cd .\guardian-auth-server
node --test .\dev-tally-current-terms-block-digest.test.js
if ($LASTEXITCODE -ne 0) { throw '단위 테스트 실패' }
$secure = Read-Host 'Tally API Key' -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $env:MD_DEV_TALLY_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
  node .\dev-tally-current-terms-block-digest-check.js
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
  Remove-Item Env:MD_DEV_TALLY_API_KEY -ErrorAction SilentlyContinue
}
```

계약서 원문·고객 개인정보·서명 링크·API 키 출력/저장 금지, 신규비용 0원, 운영용 `PRzER1` 무수정, `NEEDS_REVIEW` 및 계약·결제·이용권 자동 승인 차단 유지.

## 2026-12-01 safeHTMLSchema TEXT 6개 실패의 타입별 원인 식별

사용자 PC의 인증된 최신 출력:

- `currentFormBlockCount:150`, 해시 `18e124a7d0a5ad225da9d862320b3cc9b7ce13ee7daa021d08b11c61e69e19b3` 변경 없음.
- `textBlockCount:16`, `safeHtmlSchemaTextBlockCount:10`, `safeHtmlSchemaTextBlockInvalidCount:6`. `safeHtmlSchemaBlockCount:60`은 TEXT만이 아니라 다른 표시 블록을 포함한 전체 성공 수임.
- `safeHtmlSchemaNestedContainerCount:58`, `safeHtmlSchemaMaxDepth:1`은 **성공한 블록에서만** 집계된 구조 값. 실패한 6개의 실제 원인을 아직 판정할 수 없음.
- 버전 1.0, 시행일 2026-12-07 문구는 현재 블록에서 발견. `possibleClauseNumbers:[]`인 것은 6개의 거부된 블록에 조항이 있을 가능성 또는 텍스트 세그먼트 규칙과 다른 형식의 가능성을 포함함. 계약서 조항이 없다는 증거 아님.

코드 보완:

- `dev-tally-current-terms-block-digest.js`의 파서를 변경하여 형식 불일치 시 TEXT 원문 없이 **고정된 분류 오류** 반환. 예: ROOT_NOT_ARRAY, CONTAINER_HAS_NON_ARRAY_ITEM, RUN_HAS_NON_ARRAY_METADATA, RUN_TOO_MANY_MEMBERS, DEPTH_LIMIT, NODE_COUNT_LIMIT. 출력 속성 `safeHtmlSchemaInvalidReasons` (전체 표시용 블록), `safeHtmlSchemaTextInvalidReasons` (TEXT 전용)으로 집계.
- 원문 데이터·토큰·URL·블록 ID·해시를 새로 출력하지 않고, 기존 계약 검증 게이트 모두 false 유지.
- 신규 테스트 2개 추가하여 새 실패 분류의 집계 정확도와 비밀 값 미노출 검증; `dev-tally-current-terms-block-digest.test.js` 전체 **29개 합성 테스트 별도 점검 29 PASS, 0 FAIL**. 사용자 Windows 전체 npm 테스트는 아직 확인 전.
- 직전 예상 전체 1128개 + 2개 = **예상 1130개**(PC 실행 확인 전에는 확정 불가).

로컬 사용자 확인 (다른 중복 테스트 반복 불필요):

```powershell
cd "$HOME\mungtheland-contract-check"
$changes = git status --porcelain
if ($changes) { throw 'Git 변경 파일이 있어 중단합니다.' }
git fetch origin feature/dev-contract-archive-design
git switch --detach origin/feature/dev-contract-archive-design
cd .\guardian-auth-server
node --test .\dev-tally-current-terms-block-digest.test.js
if ($LASTEXITCODE -ne 0) { throw '테스트 실패' }
$secure = Read-Host 'Tally API Key' -AsSecureString
$p = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $env:MD_DEV_TALLY_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($p)
  node .\dev-tally-current-terms-block-digest-check.js
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p)
  Remove-Item Env:MD_DEV_TALLY_API_KEY -ErrorAction SilentlyContinue
}
```

새 출력의 `safeHtmlSchemaTextInvalidReasons`만으로 TEXT 6개를 거부한 **배열 구조의 종류**를 구분한 뒤 다음 파서 수정을 결정. 통과 이전에 계약 원문/서명 승인 하지 않음. 비용 0원, 운영용 Tally `PRzER1` 무수정.

## 2026-12-01 실제 Tally TEXT 6개 `RUN_HAS_NON_ARRAY_METADATA` 원인 분석 및 수정

사용자의 최신 인증된 DEV `GET /forms/OQGrdk` 비식별 진단:

- 전체 폼 블록 150개, 기존 SHA-256 `18e124a7d0a5ad225da9d862320b3cc9b7ce13ee7daa021d08b11c61e69e19b3` 동일.
- TEXT 16개 중 `safeHtmlSchemaTextBlockCount:10`, `safeHtmlSchemaTextBlockInvalidCount:6`.
- `safeHtmlSchemaTextInvalidReasons:{RUN_HAS_NON_ARRAY_METADATA:6}`. 즉 **TEXT 6개의 텍스트 실행 단위에서 두 번째 이후 요소에 배열 아닌 형식이 있다**. 그 형식이 실제 object인지 숫자/문자열/불리언인지는 **아직 직접 검증되지 않았음**.
- 참고용 실제 Tally API 사례(비공식): https://academy.mobayilo.com/learn/web-development/debugging-third-party-apis 는 TEXT/TITLE 라벨이 `safeHTMLSchema:[["Text",{}]]` 형태로 저장되는 예시를 제시. 따라서 plain JSON object 형태의 서식 메타데이터가 유력하며, 실제 멍더랜드 데이터에서 사용했는지는 재조회로 확인할 것.

**DEV 브랜치 코드 수정**:

- `dev-tally-current-terms-block-digest.js`: schema 텍스트 튜플 `[첫 번째 문자열, 메타데이터...]`에서 서식 메타데이터가 `[]`, `{}` 또는 `null`인 경우 허용. **오직 첫 문자열만 표시 문구 후보에 사용하며 메타데이터 키/값과 고객 이름/URL 등을 검색하거나 출력하지 않음**.
- 메타데이터가 숫자·문자열·불리언 등일 때에는 여전히 `RUN_HAS_UNSUPPORTED_METADATA_TYPE`으로 거부(fail-closed). 중첩·크기 제한 유지.
- `safeHtmlSchemaObjectMetadataRunCount`라는 **객체 메타데이터 발생 실행 단위 수**를 새로 집계. 실제 6개의 원인이 object였으면 오류 건수가 0으로 줄어들 수 있음. 이 카운트는 정적 문구의 서식 구조만 나타내며 계약 증거가 아님.
- 관련 합성 테스트 3개 추가, 원래 테스트 중 object가 잘못된 메타데이터라고 가정한 2개는 primitive metadata를 거부하는 형태로 변경.
- 해당 파일의 합성 테스트 **32/32 PASS** 별도 V8 점검 (Node Windows 전체 테스트 아님). 지난 문서 예상 전체 1130개 + 신규 3개 = **1133개 예상**. 전체 통과는 사용자 PC 테스트 전 미확정.

**사용자 PC에서 재검증**:

```powershell
cd "$HOME\mungtheland-contract-check"
$changes = git status --porcelain
if ($changes) { throw 'Git 변경 파일이 있어 중단합니다.' }
git fetch origin feature/dev-contract-archive-design
git switch --detach origin/feature/dev-contract-archive-design
cd .\guardian-auth-server
node --test .\dev-tally-current-terms-block-digest.test.js
if ($LASTEXITCODE -ne 0) { throw '단위 테스트 실패' }
$secure = Read-Host 'Tally API Key' -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $env:MD_DEV_TALLY_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
  node .\dev-tally-current-terms-block-digest-check.js
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
  Remove-Item Env:MD_DEV_TALLY_API_KEY -ErrorAction SilentlyContinue
}
```

관찰할 값: `safeHtmlSchemaTextBlockCount` (16 기대, 확정 아님), `safeHtmlSchemaTextBlockInvalidCount` (0 기대, 확정 아님), `safeHtmlSchemaTextInvalidReasons`, `safeHtmlSchemaObjectMetadataRunCount`, `possibleClauseNumbers` (1~8 기대, 확정 아님), 버전 1.0/시행일 존재.

**계약 유효성**: 2026-11-29 테스트 제출 12건은 2026-12-07 시행일 이전이며 어떤 추출 성공도 실제 게시/당시 노출/서명시점 약관/웹훅 HMAC/원본 보존의 검증을 대신하지 않음. 모든 `NEEDS_REVIEW` 및 계약·ERP 승인·결제·이용권 발급·배포 차단 계속. 추가 비용 0원, 운영용 `PRzER1` 수정 없음.

## 2026-12-01 TEXT 6개 `RUN_HAS_UNSUPPORTED_METADATA_TYPE` 실제 원인 후속

사용자가 재실행한 DEV OQGrdk 진단: TEXT 총 16개, 파서 성공 10·실패 6, `safeHtmlSchemaTextInvalidReasons:{RUN_HAS_UNSUPPORTED_METADATA_TYPE:6}`, `safeHtmlSchemaObjectMetadataRunCount:0`, `possibleClauseNumbers:[]`. 블록 150개, 원본 SHA-256 `18e124a7d0a5ad225da9d862320b3cc9b7ce13ee7daa021d08b11c61e69e19b3` 이전과 동일, 버전 1.0 및 시행일 문자열 발견.

구조 판단: 서식 속성을 배열과 plain-object만 허용했을 때 6개 오류 유형이 `RUN_HAS_NON_ARRAY_METADATA`에서 `RUN_HAS_UNSUPPORTED_METADATA_TYPE`으로 바뀜. 이 값은 일반적인 JSON 문자열/숫자/불리언 등 scalar 메타데이터를 반영할 가능성이 있으며, **실제 각 값의 종류는 아직 관찰하지 않았음**. 원문/서식값/URL을 노출하지 않기 위해 알려진 JSON scalar 문자열(길이 10000 이하), 유한 숫자, 불리언은 opaque formatting으로만 처리하고 **각 튜플의 1번째 문자열만 문구 후보로 사용**하도록 변경. 메타데이터 내부 값은 절대 추출하거나 정규식 검사·출력하지 않음. null/array/plain object도 기존처럼 opaque.

DEV 코드 업데이트: `dev-tally-current-terms-block-digest.js`, `dev-tally-current-terms-block-digest.test.js`.
- `safeHtmlSchemaPrimitiveMetadataRunCount`, `safeHtmlSchemaPrimitiveMetadataTypes:{string,number,boolean}` 새 **비식별 집계**.
- 비정상 값, 부적절하게 긴 서식 문자열, 초과 깊이/크기는 fail-closed. 기존 계약서 원문/서명/제출 기록, 운영 Tally 수정 없음.
- 새 합성 테스트 1개 추가, 기존 scalar 거부 테스트는 opaque scalar 허용 검증으로 조정. 해당 파일의 **33/33 합성 테스트 V8 독립 실행 PASS**. Windows `node --test`/전체 `npm.cmd test`는 아직 사용자 검증 필요.
- 이전 예상 전체 테스트 1133건 + 신규 테스트 1건 = **1134건 예상** (전체 실행 전 확정 금지).

재검사 시에는 현재 폼 GET 고정 `OQGrdk`만 호출하고 `safeHtmlSchemaTextBlockCount`, `safeHtmlSchemaTextBlockInvalidCount`, `safeHtmlSchemaPrimitiveMetadataRunCount`, `safeHtmlSchemaPrimitiveMetadataTypes`, `possibleClauseNumbers`, `currentVersionTextHints`, `expectedEffectiveDateMentionedInText` 값만 비교. 실패가 여전하면 임의의 원문 덤프 금지, 구조 분류 후 중단.

단위 테스트 & API 재검증: 이전 `dev-tally-current-terms-block-digest-check.js` 명령 재사용. 운영 Tally `PRzER1` 및 실제 고객 저장소 무수정, 신규 비용 0원.

**중요**: 위 문구 힌트 분석과 `form.updatedAt`은 제출 당시 공개/게시/표시된 계약 원문이나 동의 완결성을 보증하지 않음. 2026-11-29 테스트 12건은 2026-12-07 시행일 이전이므로 전부 `NEEDS_REVIEW`; `contractSignedVerified:false`, `paymentEligible:false`, `passIssuable:false`, `deploymentAllowed:false` 유지.