# 멍더랜드 DEV v1.1 이용계약서 원문 조사 결과와 조치

작성일: 2026-12-01 / 분리 개발 브랜치 `feature/dev-contract-archive-design`
**정책:** 신규 인프라 비용 0원. 이 문서는 승인된 계약서도, 현재 Tally 화면의 원본도, 고객 서명 증거도 아님.

## 실제 확인한 소스

| 출처 | 확인한 정보 | v1.1 전문 판정 |
|---|---|---|
| `guardian-auth-server/DEV_TALLY_FORM_TERMS_OBSERVED_2026-12-01.md` | 개발용 Tally `OQGrdk`에서 **2026-12-01에 관찰한** v1.0 / 시행일 2026-12-07 / 제1~8조. 과거 고객별 화면 원본 아님 | v1.0 관찰용, v1.1 아님 |
| `guardian-auth-server/admission-intake.js` | `DEFAULT_CONTRACT_TARGET = {version:'1.1', effectiveDate:'2026-12-07'}`; 기본 `sourceVerification:'PENDING_VERIFICATION'` | 버전 문자열만 있으며 계약 본문 없음 |
| `guardian-auth-server/dev-contract-terms-version-registry.js` | v1.0·v1.1 모두 승인되지 않은 버전 참조. 독립 승인 PIN과 제출 당시 약관 증거 요구 | 미승인 |
| `docs/daycare-service-agreement-draft.md` | 계약 전 **고객 배포 금지**라고 명시된 이전 운영정책 초안. 시간별 상품 등 최신 8·12·16·20회권 정책과 다른 항목 존재 | 승인 전 초안; v1.1 증거로 사용 금지 |
| GitHub 과거 계약서 초안 커밋 `517aac2e6ae11c240e8df26f04818d364a44cb06` | 2026년 11월 초 작성된 문서 초안, 확정 전 표시 | v1.1 원문 아님 |
| 연결된 멍더랜드 Google Drive 내 계약서/버전명 파일 검색 | 관련 문서명 검색은 주로 Tally 개발 및 운영용 **스프레드시트** 반환; v1.1 승인 계약서의 독립적인 문서 파일은 확인하지 못함. 보호자 응답 행은 이 조사를 위해 읽지 않음 | v1.1 전문 확보 안 됨 |
| 공개 Tally URL 읽기 시도 | 웹 조회 도구로 `PRzER1`, `OQGrdk` 현재 본문 접근 실패 | 현재 게시 원문/과거 버전 확정 불가 |

## 결정

**v1.1 계약서 전문은 아직 원본 출처가 확인되지 않음.** GitHub의 1.1 코드 상수, 합성 테스트, 오래된 초안, 2026-12-01의 v1.0 관찰 기록을 임의로 v1.1의 승인된 계약 전문으로 간주하지 않는다.

현재 2026-12-01 이전/당일 테스트 제출에 대해 제출 당시 약관, 선택 동의 문구, 실제 서명 원본, Tally 수정이력 및 적용시각이 검증되지 않았다. 정합성 문제를 단순히 버전 숫자 수정이나 문서 복사로 해결하면 안 된다.

## 안전성 보강

`admission-intake.js`의 합성 워크플로 계약 확정 경로에서 외부 설정 `sourceVerification:'VERIFIED_ACTUAL'`만 사용해도 실제 서명/약관 원본이 검증된 것으로 오인될 수 있는 여지를 차단했다. **아직 실제 독립 증거 검증 어댑터가 없기 때문에** 현재는 `REAL_CONTRACT_EVIDENCE_GATE_NOT_CONNECTED`로 실패(409)한다.

- 기존 `sourceVerification:'SYNTHETIC_FIXTURE'`이고 `SYNTHETIC_FIXTURE` 채널의 가상 테스트만 기존 처리 허용.
- 실제 Tally 채널에서 `source:'VERIFIED_PROVIDER_INGESTION'`을 주장하거나 버전·시행일이 일치해도 `VERIFIED_ACTUAL` 계약 확정 차단.
- 사용자·운영자에게 새 버전이나 계약 원문을 자동 생성/승인하는 루트 없음.
- 기존 운영 ERP, Tally 운영용 `PRzER1`, DEV Tally `OQGrdk`, Google Sheets, Firestore, GCS, Cloud Run 수정 없음.

## 이후 0원으로 진행할 원문 확보 및 비교

1. 새 인프라 구축이 아닌 **기존 Tally 관리 화면의 열람 기능**으로 운영용 `PRzER1` 또는 개발용 `OQGrdk`에서 현재 표시되는 계약 전문, 버전, 시행일, 별도 동의 질문의 정확한 문구를 확인한다. 이 동작은 **현재 화면 관찰**에 불과하며 이미 제출한 과거 수락 기록의 재현이 아니다. 양식 수정, 게시, 테스트 제출은 하지 않는다.
2. v1.1이라고 표시된 **제1~8조 전체 전문**의 독립적인 버전/승인 기록을 검증한 후, 이름·전화번호·서명·고객 응답이 없는 UTF-8 로컬 `.txt`로만 보관한다.
3. 기존 오프라인 CLI에만 입력: `node .\dev-contract-version-reconciliation-check.js --candidate "C:\\개인로컬경로\\verified-v11-terms.txt"`. v1.0 관찰문서와 각 조의 SHA-256 차이를 표시하되, 같든 다르든 승인 불가.
4. 제출 당시 실제 Tally 원문/동의/서명/계약 사본 제공 증거가 독립 검증될 때까지 `NEEDS_REVIEW`, `contractSignedVerified:false`, `paymentEligible:false`, `passIssuable:false` 유지.

## 안전한 회귀 테스트

```powershell
cd "$HOME\mungtheland-contract-check"
$changes = git status --porcelain
if ($changes) { throw "Git 변경 파일이 있어 중단합니다." }
git fetch origin feature/dev-contract-archive-design
git switch --detach origin/feature/dev-contract-archive-design
cd .\guardian-auth-server
node --test .\admission-intake.test.js
npm.cmd test
node .\dev-contract-version-reconciliation-check.js
```

기존 전체 **977 PASS** 이후 신규 실계약 경로 차단 회귀 테스트 **2개** 추가: 예상 전체 **979개**. 코드 구문 검사는 별도 완료해야 하고, Node.js 테스트 통과는 실제 PC 결과로 확인한다.


## 0원 추가 조사 경로 — Tally 공식 Version history / PDF

2026-12-01 현재 공식 Tally 문서 기준:
- Tally 에디터 우측 상단 **Version history** → 왼쪽 목록의 과거 버전 클릭 → **Preview**로 과거 양식의 텍스트·질문·설정·조건식 등을 열람 가능. 무료 플랜은 최근 **7일**, Pro는 30일, Business는 90일. 버전이 자동 저장되는 시점은 블록 수정 및 최소 5분 경과 조건에 영향을 받으므로 **과거 버전이 항상 존재한다고 단정하지 말 것**. 과거 버전 복구는 **Restore** 버튼을 별도로 눌러야 하며 발행은 **Publish** 버튼이 별도이므로 **둘 다 절대로 누르지 않는다**.
- 2026-12-01에 조사한다면 11월 말 수정 이력 일부가 무료 버전 기록에 남아 있을 **가능성**이 있음. 운영용 PRzER1·개발용 OQGrdk에서 각각 **열람만** 하고 내용 수정, 복구, 재게시, 저장 및 새 제출을 하지 않는다.
- 조사시 기록할 **비개인정보 메타데이터**: 양식 구분/내부 Form ID(확인된 경우만)/버전 기록 시각/제1~8조 전문/표시 버전 및 시행일/동의 5개 원문과 조건/그 화면이 당시 발행됐는지의 독립 증거 여부. 이름·전화번호·생년월일·고객 답변·실제 서명은 GitHub로 옮기지 않는다.
- Tally Submissions 탭에서 기존 제출의 PDF를 **무료로 내보낼 수 있음**. PDF에 전자 서명 블록의 이미지가 표시될 수 있으나, **현재 양식 테마/레이아웃 수정은 추후 PDF에도 반영**될 수 있으므로 나중에 생성한 PDF 화면만으로 `당시 표시된 계약 전문`을 증명했다고 처리하면 안 됨. 서명 이미지는 원본 파일과 별도로 보존·검증해야 한다. 기존 응답/PDF에 포함된 보호자 개인정보는 로컬의 접근 제한된 위치에만 보존하고 GitHub에 업로드 금지.

공식 근거:
- https://tally.so/help/form-version-history
- https://tally.so/help/create-a-pdf-from-form-responses
- https://tally.so/help/electronic-signatures

핵심: **Version history의 Preview에서 정확한 제1~8조를 찾아도 그 페이지가 과거 특정 제출 당시 실제로 발행·표시됐다는 증거는 별개다.** 검증되지 않은 시간대/게시 이력은 `NEEDS_REVIEW`로 남긴다.
