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
