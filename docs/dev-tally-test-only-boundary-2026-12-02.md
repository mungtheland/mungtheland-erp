# 멍더랜드 DEV Tally 테스트 제출 안전 경계 — 2026-12-02

## 현재 실측/제약

- **읽기 전용 Google Sheets**: DEV 입소 `OQGrdk` 연결 문서 `시트1!A1:C60` 조회에서 2026-11-29 기존 12건(고유 ID 12건), 2026-12-02 신규 0건 확인.
- 사용자는 Work 브라우저에서 이름에 `TEST-20261202`를 포함한 가상 입소 자료를 채웠고, 사진/영상 홍보는 `동의하지 않음`; 전화번호는 비움. 계약 동의와 전자서명 단계에서 제출을 중지한 상태로 보고.
- **TEST 표시만으로 Tally 서명 필드가 테스트 전용이 되는 것은 아님**. Tally는 서명을 제출에 저장하고 서명 포함 PDF를 생성할 수 있다고 공식 문서에 명시함.
- 기존 DEV 양식은 제1~8조 계약 동의와 작성자가 실제로 작성했다는 서명이 필수임. 가상의 보호자 명의로 계약 동의/서명을 대신 생성하는 방식은 현재 원본 양식에 적용하지 않음.
- 0원 신규비용 조건: 유료 웹 브라우저 자동화 사용 금지. 운영용 Tally `PRzER1`과 운영 ERP 무수정. 과거 제출 12건의 소급 계약 인정 금지.

## 권장 비구속 TEST 경로 (Work용, 실제 변경 미수행)

1. DEV 원본 `OQGrdk`는 **복제 원본으로만 사용**. 먼저 현재 버전/블록 지문을 보존하고 원본을 수정하지 않는다.
2. 같은 테스트 계정에서 별개의 **비구속 `TEST ONLY / NOT A CONTRACT`** 사본을 만든다. 운영용 `PRzER1`은 열거나 수정하지 않는다.
3. 사본 첫 화면에 가상의 테스트 입력이며 계약 체결/서비스 이용 동의가 성립하지 않음을 명시한다.
4. 법적 동의·사실 확인·전자서명을 요구하는 블록은 테스트 사본에서 제거하거나 **'테스트 수행 확인'**이라는 별도 비서명 안내/선택 항목으로 대체한다. 실제 계약 서명을 흉내 내지 않는다.
5. 사본을 기존 53열 계약 응답 시트에 연결하지 않는다. 별도 격리 DEV 시트 또는 Tally 자체 Submissions 탭으로만 테스트 응답을 관찰한다.
6. 가상의 `TEST-20261202` 데이터 한 건만 제출하고, 사본의 신규 ID 1개와 제출 시각을 확인한다. 비밀 키/실제 연락처/서명 URL/토큰 값은 로그나 GitHub에 노출하지 않는다.
7. 이 복제 사본 테스트는 **별개 사본의 UI/응답 경로만 검증**한다. 실제 `OQGrdk` → 고정 DEV Sheets → 서버 토큰 발급 → 결제서 `VpJWxM` E2E 통과로 간주하지 않는다.
8. 원본 DEV E2E는 제출자가 실제 동의를 확인할 수 있는 유효한 절차, 시점(2026-12-07 이후), 원문 보관, 인증된 입소 제출 ID 및 별도 결제 증빙 경계가 확인된 뒤에만 진행한다. 기존 테스트 기록은 `NEEDS_REVIEW` 유지.

## 인증·안전 근거

- Tally 공식 전자서명: https://tally.so/help/electronic-signatures
- Tally 공식 완료 제출 관리: https://tally.so/help/form-submissions
- Tally 공식 서명 포함 PDF 출력: https://tally.so/help/create-a-pdf-from-form-responses

**상태**: 이 문서는 실행 지시와 경계 검토 기록이며, Tally 복제·서명·제출·Google Sheets 쓰기 모두 **미실행**. 실제 신규 제출 여전히 0건.


## 2026-12-02 TEST ONLY 양식 신규 제출 결과

- 사용자가 Work에서 **복제본 `https://tally.so/r/2jNe8j`를 게시**하고 계약 동의·전자서명 대신 비구속 테스트 체크박스를 사용했다고 보고.
- 테스트용 가상 보호자·반려견 이름에 `TEST-20261202` 표기, 사진·영상 홍보 `동의하지 않음`, 복제본 Tally Submissions 탭에서 **완료 응답 정확히 1건**을 사용자가 확인. 이는 현재 **사용자 Work 결과 보고**에 근거하며, Tally 인증 API의 독립 확인은 아직 진행하지 않음.
- 사용자 보고에 따르면 원본 개발 양식 `OQGrdk`, 운영 양식 `PRzER1` 및 고객 신청 응답 수정·제출은 0건.
- Google Sheets 연결 계정으로 원본 개발용 `시트1!A1:C50`을 다시 **읽기 전용 조회**: 제출 ID 12개, 고유 ID 12개, 날짜는 전부 2026-11-29. 복제본 테스트 제출이 원본 개발용 접수 대장에 **혼입되지 않았음**을 확인.

### 신규 TEST ONLY 전용 API 카운트 진단

- `guardian-auth-server/dev-tally-test-only-clone-readonly.js`: 정해진 `GET /forms/2jNe8j/submissions?page=1&limit=20&filter=completed&startDate=...&endDate=...`만 허용, **2026-12-02 KST** 필터에 정상 완료 응답 정확히 1건인지 확인. `hasMore`, ID 중복, 출처 양식 불일치, 잘못된 날짜, 불완전 제출은 FAIL-CLOSED.
- `guardian-auth-server/dev-tally-test-only-clone-readonly-check.js`: 비밀키를 일시 환경 변수 `MD_DEV_TALLY_API_KEY`로만 전달, 원문 응답·고객 정보·토큰 URL·정확한 ID 및 내용 미출력. POST/PATCH/DELETE/저장 없음.
- `guardian-auth-server/dev-tally-test-only-clone-readonly.test.js`: 합성 테스트 10건. GitHub 최신 버전 구문 PASS, V8 합성 실행 **10 PASS / 0 FAIL**. 실제 Tally API GET의 완료 건수 검증은 **사용자 PC 실행 전**.
- 완결 제출 1건 확인만으로 테스트 사본의 법적 효력 여부·서명 삭제·마케팅 선택·원문 진정성·ERP 연계 여부를 독립 검증한 것으로 볼 수 없다. 모든 계약 승인·정산·이용권 발급 `false`.

### Windows 읽기 전용 확인 명령

```powershell
cd "$HOME\mungtheland-contract-check"
if (git status --porcelain) { throw 'Git 변경 파일이 있어 중단합니다.' }
git fetch origin feature/dev-contract-archive-design
if ($LASTEXITCODE -ne 0) { throw 'Git fetch 실패' }
git switch --detach origin/feature/dev-contract-archive-design
if ($LASTEXITCODE -ne 0) { throw 'Git 전환 실패' }
cd .\guardian-auth-server
node --test .\dev-tally-test-only-clone-readonly.test.js
if ($LASTEXITCODE -ne 0) { throw '합성 테스트 실패' }
$secure = Read-Host 'Tally API Key (숨김 입력)' -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $env:MD_DEV_TALLY_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
  node .\dev-tally-test-only-clone-readonly-check.js
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
  Remove-Item Env:MD_DEV_TALLY_API_KEY -ErrorAction SilentlyContinue
}
```

복제본과 기존 `OQGrdk`는 서로 다른 폼 및 제출 ID를 사용한다. **복제본 테스트 1건을 원본 DEV 시트로 수동 복사하거나, 기존 입소 토큰 저장소에 발급하는 행위는 금지.** 다음 E2E 검증은 별도 격리 테스트 수신/토큰 저장 경로를 먼저 만든 후 진행.


## 2026-12-02 실제 Tally API GET 독립 확인 PASS

사용자가 Windows DEV PC에서 `node dev-tally-test-only-clone-readonly-check.js`을 실행해 보고한 **실제 API 응답**:

- `reason: TEST_CLONE_ONE_COMPLETED_SUBMISSION_OBSERVED`
- `cloneOneCompletedSubmissionApiVerified: true`
- `sourceFormId: 2jNe8j`, `dayKst: 2026-12-02`
- `expectedCompletedSubmissionCount: 1`, `observedPageCount: 1`, `acceptedUniqueInTargetDayCount: 1`, `invalidRecordCount: 0`, `hasMore: false`
- `readOnly: true`, `writes: 0`, `newSpendKrw: 0`, `noResponseValuesOrIdentifiersOutput: true`
- `status: NEEDS_REVIEW`는 설계된 **계약/결제 승인 거부 상태**이며 카운트 검사 실패가 아니다. 원본 DEV와 운영용은 오염시키지 않았음.
- `signaturePresentVerified`, `legalConsentRemovedIndependentlyVerified`, `marketingOptOutIndependentlyVerified`, `contractSignedVerified` 모두 false. UI의 사본 계약 필드 수정은 사용자 Work 보고를 인용할 수는 있으나 Tally API 카운트만으로 독립 검증할 수 없음.

### 다음의 실제 분리된 E2E 작업 범위

1. 원본 개발 결제서 `VpJWxM`을 **운영 변경 없이 별도 TEST ONLY 사본**으로 복제한다. 사본 URL/ID를 고정하고 제목과 첫 블록에 '개발 테스트 전용 · 실제 결제·계약 아님' 표시.
2. 사본에서 실제 입금 지시, 거래 완료 표현, 계약 서명, ERP 승인·이용권 발급 자동화를 제거하거나 비활성화한다. **실제 결제 제출이 아닌 가상 결제 검증용**임을 확인.
3. 기존 원본 DEV 입소 12건 시트 및 원본 DEV 결제 `DEV_결제서_응답` 시트에 사본의 TEST 응답이 기록되지 않도록 연결을 분리한다.
4. 사본 결제 양식의 `intakeLinkToken` 또는 `testIntakeReference` Hidden field와 그 전달 방법을 확인한다. 실제 계약 발급 토큰과 **키·보관소·환경을 완전히 분리**한다.
5. 테스트 데이터에는 `TEST-20261202` 가상 자료만 사용한다. 정확히 한 번의 가상 결제 제출 후 **두 TEST ONLY 사본 간** 1:1 연결을 검증한다.
6. 개발용 실제 입소·결제 연동 및 이용권 발급은 여전히 **NO-GO**. 테스트 사본 E2E를 실제 계약 증명/정산 증명으로 승격하거나 원본 DEV 시트로 역기입하지 않는다.


## 2026-12-02 TEST ONLY 입소-결제 서버 REST 참조 대조

**사용자 Work 보고(단독 사실):** 별도 TEST ONLY 결제서 `https://tally.so/r/Vp50GJ` 1건 생성, 2026-12-02 결제 제출 1건, `testIntakeSubmissionId` 필드 값이 TEST ONLY 입소 `2jNe8j` 제출 ID와 일치함을 Tally UI에서 확인. 원본 DEV `OQGrdk`/`VpJWxM`, 운영 `PRzER1`, 구글 시트·웹훅·ERP 무수정, 가상 계좌이체 선택일 뿐 실제 입금 0원.

### 구현한 안전한 읽기 전용 서버 검증기

- `guardian-auth-server/dev-tally-test-only-pair-readonly.js`: Tally API `GET /forms/2jNe8j/submissions`, `GET /forms/Vp50GJ/submissions` **정확히 두 경로**; 두 응답 모두 2026-12-02 KST 완결 제출 1건, 고유한 유효 ID, 양식 ID 정확성, `hasMore=false`, 응답 questionId 중복/출처 불일치 차단, 결제 제출 시간 ≥ 입소 제출 시간 확인.
- 결제 제출의 `questions[]`에서 title이 `testIntakeSubmissionId`인 유일한 질문 ID를 찾아 `responses[].questionId`와 연결하고, `answer`를 입소 제출의 `submission.id`와 바이트 수준 정확히 비교. 질문명이 변경되거나 hidden field가 questions 배열에 없으면 **FAIL CLOSED**. 항목명이 존재한다는 것만으로 진위 승인하지 않음.
- `guardian-auth-server/dev-tally-test-only-pair-readonly-check.js`: Tally API key는 로컬 환경 변수만 사용. 원문 ID/응답/홍보 동의/서명/URL/로그 값 출력 없음. 쓰기 API, ERP, 원본 시트 접근 없음.
- `guardian-auth-server/dev-tally-test-only-pair-readonly.test.js`: 14개 합성 테스트 모두 PASS, 세 파일 구문 검사 PASS (V8 isolated JS test harness). **실제 Windows Node 및 실제 Tally REST 쌍 조회는 미실행**.
- 검증 성공 시에도 상태는 `NEEDS_REVIEW`, 사유 `TEST_PAIR_TALLY_SOURCE_REFERENCE_MATCHED`, `tallySourceReferenceMatched=true`. 이유는 서버가 Tally에 저장된 값 일치를 검증해도 URL의 가변 참조값이 서버 발급/서명된 것이 아니므로 권한·위조방지·재사용 차단의 증거가 되지 못하기 때문.

### Windows 검증

```powershell
cd "$HOME\mungtheland-contract-check"
if (git status --porcelain) { throw 'Git 변경 파일이 있어 중단합니다.' }
git fetch origin feature/dev-contract-archive-design
if ($LASTEXITCODE -ne 0) { throw 'Git fetch 실패' }
git switch --detach origin/feature/dev-contract-archive-design
if ($LASTEXITCODE -ne 0) { throw 'Git switch 실패' }
cd .\guardian-auth-server
node --test .\dev-tally-test-only-pair-readonly.test.js
if ($LASTEXITCODE -ne 0) { throw '합성 테스트 실패' }
$secure = Read-Host 'Tally API Key' -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $env:MD_DEV_TALLY_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
  node .\dev-tally-test-only-pair-readonly-check.js
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
  Remove-Item Env:MD_DEV_TALLY_API_KEY -ErrorAction SilentlyContinue
}
```

### 예상 결과와 차단 조건

- `TEST_PAIR_TALLY_SOURCE_REFERENCE_MATCHED` & `tallySourceReferenceMatched:true`: Tally API에서 원본 응답 2건을 독립 조회해 저장된 필드의 **일치**를 확인했음. 그래도 `referenceWasIssuedByServerVerified:false`, `referenceTamperProof:false`, `referenceReplayProtected:false`, `paymentEligible:false`.
- `TEST_PAIR_HIDDEN_FIELD_NOT_UNIQUE` / `TEST_PAIR_HIDDEN_FIELD_RESPONSE_MISSING`: 질문명·ID 매핑 미검증. Tally UI로 정확한 복제본 질문 ID를 확인하기 전에는 질문명을 임의 추측하거나 결제 API 값을 다른 필드로 갈아끼우지 않음.
- `TEST_PAIR_REFERENCE_MISMATCH`: 결제 양식이 다른 입소 ID를 참조. 소급 보정/발급 금지.
- 상태에 상관없이 API 키, 원본 제출 ID, 고객정보, 결제 참조 토큰을 GitHub·채팅·로그에 유출하지 않음.

### 출처

- Tally 공식 API list submissions: https://developers.tally.so/api-reference/endpoint/forms/submissions/list
- Tally 공식 API versioning/GET-only patterns: https://tally.so/help/api
