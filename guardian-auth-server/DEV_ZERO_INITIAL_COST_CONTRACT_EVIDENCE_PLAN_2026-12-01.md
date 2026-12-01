# 멍더랜드 계약 증거 검증 — 신규 초기비용 0원 계획

결정일: 2026-12-01 (Asia/Seoul)
정책: **초기 신규 인프라 비용 0원, 신규 유료 서비스 0개, 클라우드 자원 생성·잠금·배포 0건.**
기준: 사용자 요청에 따라 기존 DEV Google Cloud 인프라 구축 계획의 과금 가능 단계는 보류. 이 문서는 계획과 소스 점검만 다루며 실제 신규 클라우드 요금이 0원이라고 보증하지 않음.

## 1. 비용 정책

**즉시 허용:** 현재 연결된 GitHub 개발 브랜치에 비식별 코드/테스트/문서 추가, 기존 PC에서 Node.js 단위 테스트, GitHub에 이미 저장된 비개인정보 DEV 관찰 기록과 코드 설정의 읽기 전용 비교. 실행 전후 실제 결제 계정 과금은 이 문서에서 단정하지 않음.

**초기비용 0원과 충돌하므로 중단:** Cloud Run 배포, GCS 버킷 생성/객체 업로드, Bucket Lock/Retention 변경, Secret Manager 비밀 생성, Firestore 새 기록 저장·IAM 변경, 유료 도메인·외부 SaaS 구독, 유료 테스트 제출. **기존 Google Cloud의 무료 할당량을 이용하면 무조건 0원이라는 추정도 사용하지 않음.**

사용자 승인 없이 이 단계의 어떤 코드도 클라우드 쓰기·Tally 양식 편집·금액 지출을 호출하면 안 됨.

## 2. 실제 근거가 있는 계약 버전 충돌

- 개발용 공개 Tally 관찰 기록: `DEV_TALLY_FORM_TERMS_OBSERVED_2026-12-01.md`
- 관찰 화면: `https://tally.so/r/OQGrdk` (운영용 `https://tally.so/r/PRzER1` 수정 금지)
- **공개 화면 버전 1.0**, 시행일 **2026-12-07** (관찰 기록 기준)
- **ERP 코드 `admission-intake.js` 기본 버전 1.1**, 시행일 **2026-12-07**
- 2026-12-01 이전/당일 제출은 관찰 문서의 시행일보다 앞섬. 제출 당시 실제 약관 전문과 표시 조건을 기록한 독립 증거가 없는 상황에서 관찰 버전을 소급 인정하지 않음.
- 소스 파일에 제1~8조의 문장들이 포함되어 있음. 이 문서의 SHA-256을 계산해도 **관찰 기록 파일의 해시**일 뿐, Tally가 제출 당시 실제로 표시한 약관이나 보호자의 서명 증거 해시는 아님.
- 정확한 동의 선택 문구 다섯 항목(contract, safety, disclosure, emergency, privacy)은 `dev-contract-archive-preflight.js`의 합성 설계 기준이며, 실제 DEV Tally 질문 ID·표시 문구·선택 결과로 독립 검증되지 않았음. 합성 테스트 PASS를 실제 동의 증명으로 해석하지 말 것.

## 3. 이번 0원 단계의 결과물

- `dev-contract-zero-spend-evidence-audit.js`: 로컬에서 관찰 문서와 기존 `DEFAULT_CONTRACT_TARGET`만 비교. 개발용 URL·버전·시행일·관찰일·제1~8조 존재 여부를 확인하고 관찰 조항만 SHA-256 계산.
- `dev-contract-zero-spend-evidence-audit.test.js`: 잘못된 문서/다른 양식/버전 불일치/시행일 이전 제출/동의·서명 원본 부재를 거짓 승인하지 않는 합성·실제 소스 회귀 테스트.
- `dev-contract-zero-spend-check.js`: 외부 네트워크 없이 GitHub-tracked 참고 문서만 읽는 단발성 진단 CLI.
- 결과가 정상이어도 `NEEDS_REVIEW`, `writes:0`, `initialNewSpendBudgetKrw:0`, `paidCloudEnabled:false`, `deploymentAllowed:false`, `contractSignedVerified:false`, `paymentEligible:false`, `passIssuable:false`.
- 실제 라이브 Tally 답변/서명 데이터, 보호자 개인정보, 서명 이미지, 고객 PDF, Google Cloud 기록을 GitHub에 저장하지 않음.

## 4. 계약 증거를 진짜로 연결하려면 별도로 필요한 자료

다음 6종 모두 **실제 해당 제출과 연결해** 독립 검증해야 함. 보유되지 않은 정보는 추정·대체·소급 생성 금지.

1. 독립적으로 승인된 정확한 계약서 전문 바이트, 버전 및 시행일·승인 시각
2. **그 제출 시점** 보호자가 실제로 본 계약 전문과 원본 출처·화면 버전
3. 당시 동의 문구·질문 ID·각 선택값 및 조건부 표시 로직
4. 서명 이미지 원본 바이트, 제출 ID·시각과의 연결증거
5. Tally 내부 form revision/원본 수신 기록 및 제공자 인증
6. 현장 신원 확인과 계약서 사본 제공·종료일 기준 2년 보관 절차

원본을 확보하지 못하면 `NEEDS_REVIEW`로 유지하며 결제 승인·이용권 발급 자동 처리와 연결하지 않는다.

## 5. 실행 순서 및 비용 제한

PowerShell에서 기존 계약서 테스트용 작업 폴더만 사용:

```powershell
cd "$HOME\mungtheland-contract-check"
$changes = git status --porcelain
if ($changes) { throw "Git 변경 파일이 있어 중단합니다." }
git fetch origin feature/dev-contract-archive-design
git switch --detach origin/feature/dev-contract-archive-design
cd .\guardian-auth-server
node --test .\dev-contract-zero-spend-evidence-audit.test.js
npm.cmd test
node .\dev-contract-zero-spend-check.js
```

기존 946개 + 신규 16개 = **예상 962개 테스트**. 마지막 CLI는 **정상적으로 버전 불일치를 보고하며 승인하지 않아야** 함.

## 6. 이후 비용 정책 변경 규칙

새로운 Cloud Run·Cloud Storage·Secret Manager·추가 DB 쓰기·서비스 계정 IAM 구성은 별도 명시적 예산 승인 전까지 계속 **미진행**. 가격이나 무료 사용량은 변동되므로 이미 저장된 0~2달러 시나리오를 지출 허용치로 사용하지 않음. 초기비용 0원은 오늘 새로 구매·배포할 인프라를 만들지 않는다는 범위에서 지키며, 향후 보관 의무와 실제 위탁 운영 시스템의 완성을 금전 비용 0원으로 보장하지는 않음.


## 7. 추가 진행: v1.0 관찰 기록 vs 미확보 v1.1 조항 비교 (0원)

- 개발용 Tally 공개 양식 관찰 기록(2026-12-01)에서는 **v1.0 계약서 제1~8조 전문**을 확인할 수 있지만, `admission-intake.js`에서 확인된 v1.1은 **버전 설정값과 시행일**일 뿐 **v1.1 계약서 전문이 아니다**.
- `dev-contract-version-reconciliation-plan.js`는 v1.0 참고 문서의 제1~8조를 각 조항별 SHA-256으로 정리한다. 이 해시는 **관찰문서의 정규화된 텍스트 해시**이며, 실제 보호자에게 표시됐던 서명 약관의 해시가 아니다.
- 원문이 없는 기본 실행은 `DEV_V11_EXACT_TEXT_NOT_AVAILABLE`로 실패 차단. 계약 승인·이용권 발급·과거 제출 소급 승인도 불가.
- 향후 *실제 v1.1 전문 후보*를 별도의 로컬 UTF-8 파일에 확보한 경우, `dev-contract-version-reconciliation-check.js --candidate "C:\\경로\\문서.txt"`로 제1~8조의 **본문 변경 조 번호**를 비교할 수 있다. 해당 후보는 로컬에서만 읽고 GitHub나 클라우드에 올리지 않는다. 비교 결과 일치하더라도 `DEV_V11_PROPOSAL_ARTICLES_MATCH_BUT_UNAPPROVED`, 다르면 `DEV_V11_PROPOSAL_ARTICLE_DIFFERENCES_REVIEW_REQUIRED`이며 둘 다 승인 상태가 아니다.
- v1.0 관찰문서와 내용이 같다고 v1.1이라는 버전으로 서명을 소급 변환해서는 안 된다. 문서 비교는 버전 승격이나 시행일 변경을 증명하지 않는다.
- `dev-contract-version-reconciliation-plan.test.js`는 15개의 합성/문서 근거 테스트를 포함한다. 버전 드리프트, 8개 조항의 누락/중복, 줄바꿈 정규화, 실제 문구 차이, 무단 예산 변경, 사적 텍스트 노출 및 계약 승인 차단을 검증한다.
- 실제 운영용 Tally `PRzER1`, 개발용 `OQGrdk`의 화면 내용, ERP 기본 버전 `1.1`, Firestore, GCS, Cloud Run은 **전혀 변경하지 않는다**.

PC 로컬 점검:
```powershell
cd "$HOME\\mungtheland-contract-check"
$changes = git status --porcelain
if ($changes) { throw "Git 변경 파일이 있어 중단합니다." }
git fetch origin feature/dev-contract-archive-design
git switch --detach origin/feature/dev-contract-archive-design
cd .\\guardian-auth-server
node --test .\\dev-contract-version-reconciliation-plan.test.js
npm.cmd test
node .\\dev-contract-version-reconciliation-check.js
```

예상: 기존 **962 PASS** + 신규 **15** = 전체 **977개**. 마지막 CLI가 `DEV_V11_EXACT_TEXT_NOT_AVAILABLE`, `status:NEEDS_REVIEW`, `writes:0`, `deploymentAllowed:false`를 출력하는 것이 현재 데이터에서 정상이다. 실제 테스트 결과 확인 전까지 **977 PASS를 확정하지 않음**.
