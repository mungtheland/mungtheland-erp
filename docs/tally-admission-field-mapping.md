# Tally 입소 신청 필드 대조 — MVP 3단계 CSV 보완

## MVP 5.2 편집기 증거

사용자가 제공한 편집기 캡처 요약에서 필수 동의 체크박스와 후속 필수 표시, 조건부 표시 규칙을 계약에 기록했다. 출처는 `USER_PROVIDED_EDITOR_SCREENSHOT`이며 질문 ID는 미확정이다. 단일 선택 응답의 TRUE 저장 관찰은 전 제출 변형이나 미체크 차단을 증명하지 않는다. 상세는 [MVP 5.2 편집기 증거 기록](tally-editor-evidence-mvp5.2.md)을 참조한다.

## MVP 5.0 증거 업데이트

동의·서명 증거의 상태와 보존 권고는 [계약 증거 검증 및 보존 설계](contract-evidence-and-retention.md)를 따른다. 필수 동의 다섯 항목의 저장 토큰 의미, 내부 질문 ID, 조건별 필수성은 아직 미확인이다. 값 존재만으로 동의를 승인하지 않는다. Tally 설정 확인이 끝날 때까지 운영 연동은 `BLOCKED`다.

## 증거 상태

작업 폴더에는 요청된 편집 화면 캡처 10장이나 원본 CSV 파일이 없다. 이전 단계에 사용자가 전달한 55열 CSV 구조 요약만 `VERIFIED_FROM_CSV`로 유지하며, 실제 CSV 파일/테스트 응답 값은 저장소에 추가하지 않았다. 공개 양식 URL은 이번 열람 도구에서 열리지 않았다. Tally 편집 화면 캡처나 실제 설정 export가 없으므로 form-specific 편집기 증거는 표시하지 않는다.

- CSV에서 확인된 열 번호·헤더·그룹: `VERIFIED_FROM_CSV`
- CSV 열이 실제 응답을 표현하는 형식인지에 관한 테스트: 합성 데이터만 `SYNTHETIC_TEST_ONLY`
- Tally 내부 질문 ID, 현재 운영 질문 여부, 조건부 표시/필수 규칙, webhook 형식과 인증: `PENDING_VERIFICATION`
- 편집 화면에서 직접 대조한 사항: 없음

Tally 공식 문서는 webhook의 일반 payload/signature/retry 제품 계약 근거로 별도 검토했다. 이 문서는 해당 양식의 실제 webhook 활성화, 실제 form ID 또는 actual signing-secret 설정을 증명하지 않으므로 이 항목들의 설정 상태는 `PENDING_VERIFICATION`이다.

CSV 열 순서는 1부터 센 원본 순번이다. 열 번호는 Tally 질문 ID가 아니다. CSV export 형식이 webhook payload 형식과 같다고 간주하지 않는다.

## 열 구조와 ERP 매핑 상태

**형식 범위 주의:** 이 절의 37–38열 언급은 55열 CSV parser의 기존 별도 계약이다. MVP 4의 실제 Google Sheets 51열에서 37–38열(AK:AL)은 유치원 생활 주의사항이다. 두 형식의 열 번호/의미를 서로 전파하지 않는다. Sheets의 실제 헤더는 [`tally-sheets-intake-contract.md`](tally-sheets-intake-contract.md)와 기계 판독 manifest에서 확인한다.

| CSV 열 | CSV에서 확인된 제목/범주 | 관찰된 응답 구조 | ERP 대상 후보 | 상태 및 처리 |
|---|---|---|---|---|
| 1 | `Submission ID` | 제출 식별자 후보 열 | `sourceSubmissionId` | `VERIFIED_FROM_CSV`; 진위·안정성·webhook 신뢰는 `PENDING_VERIFICATION` |
| 2 | `Respondent ID` | 응답자 식별자 열 | 자동 고객 연결에 사용하지 않음 | 열 존재 `VERIFIED_FROM_CSV`; 의미/안정성은 `PENDING_VERIFICATION` |
| 3 | `Submitted at` | 제출 시각 열 | 접수 시각 후보 | 열 존재 `VERIFIED_FROM_CSV`; 시간대·원본 보증은 `PENDING_VERIFICATION` |
| 4–40 | 보호자/반려견 정보, 공격성·행동, 건강·접종, 기생충 예방 및 주의사항 범주 | 개별 제목과 타입이 이 보고 입력에 제공되지 않음 | 기본정보는 기존 `src/Code.js` 필드 후보. 공격성/물림/자원방어/사람 접촉 거부/분리불안/질병/약/알레르기/최근 7일 증상/접종/기생충은 개별 의미 매핑 보류 | 범위/주제 `VERIFIED_FROM_CSV`; 세부 제목·타입·필수/조건부·ERP 매핑 `PENDING_VERIFICATION` |
| 5 | `보호자 휴대전화 번호를 입력해 주세요.` | 테스트 응답 공란 | `phone` 후보 | 헤더/위치 및 공란 관찰 `VERIFIED_FROM_CSV`; 현재 질문 출처 미검증 |
| 6 | `비상연락처를 입력해 주세요` | 테스트 응답 공란 | `emergencyPhone` 후보 | 헤더/위치 및 공란 관찰 `VERIFIED_FROM_CSV`; 현재 질문 출처 미검증 |
| 37–38 | 내·외부 기생충 예방 관련 열 | 제공된 테스트 응답은 두 셀 공란 | 승인된 ERP 필드 없음 | 공란 관찰 `VERIFIED_FROM_CSV`; 정상 조건부 미응답인지 원인 불명, `PENDING_VERIFICATION` |
| 41–50 | 계약 및 필수 확인/동의 항목의 2열씩 출력된 다섯 쌍 | 개별 제목·값·체크 표현은 미제공 | 검증된 논리 동의 항목별 별도 evidence | 쌍 구조 `VERIFIED_FROM_CSV`; 각 쌍의 동일 질문 ID 여부, 출력 의미, required 여부 `PENDING_VERIFICATION` |
| 51 | 사진·영상 홍보 선택 동의 | 열 존재 확인 | `photoMarketing`, 기본 false | 항목 범주 `VERIFIED_FROM_CSV`; 제목/응답 토큰/선택성 `PENDING_VERIFICATION` |
| 52 | 전자서명 | URL 또는 서명 자료 열 | 계약 증거와 별도 서명 참조 | 범주 `VERIFIED_FROM_CSV`; 응답형식·원본 보존/접근 계약 `PENDING_VERIFICATION` |
| 53 | 서명자 성명 | 서명자 이름 열 | 서명 evidence metadata | 범주 `VERIFIED_FROM_CSV`; 신청자와의 관계 검증 미확인 |
| 54 | `보호자 휴대전화 번호를 입력해 주세요. (2)` | 테스트 응답 값 있음 | `phone` 후보 중복 열 | 헤더/위치 및 값 존재 여부 `VERIFIED_FROM_CSV`; 실제 값은 기록하지 않음 |
| 55 | `비상연락처를 입력해 주세요.` | 테스트 응답 값 있음 | `emergencyPhone` 후보 중복 열 | 헤더/위치 및 값 존재 여부 `VERIFIED_FROM_CSV`; 실제 값은 기록하지 않음 |
| 별도 확인 없음 | 마케팅 수신 선택 동의 | 확인된 별도 열 없음 | `marketingMessages`, 기본 false | 존재를 가정하지 않음; `PENDING_VERIFICATION` |

## 요청 항목별 질문 대조표

아래 범위 표시는 사용자 제공 CSV 구조 요약에서 확인된 수준이다. 개별 column index와 정확한 질문 문구가 제공되지 않은 항목에는 열 번호를 임의 배정하지 않았다.

| 논리 항목 | 실제 Tally 질문 문구 | CSV 열 | ERP 후보 | 증거 출처 | 매핑 상태 |
|---|---|---:|---|---|---|
| 보호자 이름 | 원본 미확인 | 4–40 범위 내로만 확인 | `guardianName` 후보 | CSV 구조 요약, 기존 ERP schema | `PENDING_VERIFICATION` |
| 보호자 휴대전화 | `보호자 휴대전화 번호를 입력해 주세요.` 및 `(2)` 표기 열 | 5, 54 | `phone` 후보 | CSV 헤더/열 위치 요약 | `PENDING_VERIFICATION` |
| 비상연락처 | `비상연락처를 입력해 주세요` 및 마침표 표기 열 | 6, 55 | `emergencyPhone` 후보 | CSV 헤더/열 위치 요약 | `PENDING_VERIFICATION` |
| 반려견 이름·품종·생년월일·성별·중성화·체중 | 개별 문구 미확인 | 4–40 범위 내 개별 열 미확인 | 기존 `dogName`, `breed`, `birthDate`, `sex`, `neutered`, `weight` 후보 | CSV 범주 요약, 기존 ERP schema | `PENDING_VERIFICATION` |
| 물림 이력 | 원본 미확인 | 4–40 범위 내 개별 열 미확인 | 확정 ERP field 없음 | CSV 범주 요약만 | `PENDING_VERIFICATION` |
| 공격 시도/공격적으로 달려듦 | 원본 미확인 | 4–40 범위 내 개별 열 미확인 | `notes` 후보이나 의미 미확정 | CSV 범주 요약만 | `PENDING_VERIFICATION` |
| 다른 개 접근 시 경계 행동 | 원본 미확인 | 4–40 범위 내 개별 열 미확인 | `notes` 후보이나 의미 미확정 | CSV 범주 요약만 | `PENDING_VERIFICATION` |
| 자원 방어 | 원본 미확인 | 4–40 범위 내 개별 열 미확인 | `notes` 후보이나 의미 미확정 | CSV 범주 요약만 | `PENDING_VERIFICATION` |
| 사람 접촉 거부·분리불안 | 원본 미확인 | 4–40 범위 내 개별 열 미확인 | `notes` 후보이나 의미 미확정 | CSV 범주 요약만 | `PENDING_VERIFICATION` |
| 질병·복용약·알레르기·최근 증상 | 원본 미확인 | 4–40 범위 내 개별 열 미확인 | `health` 후보, 세부 schema 매핑 미확정 | CSV 범주 요약, 기존 ERP schema | `PENDING_VERIFICATION` |
| 최근 7일 내 이상 증상 | 원본 문구/기간 설정 미확인 | 4–40 범위 내 개별 열 미확인 | `health` 후보, 조건부 기간 의미 미확정 | 안전 항목 요약만 | `PENDING_VERIFICATION` |
| 예방접종 | 원본 미확인 | 4–40 범위 내 개별 열 미확인 | `vaccines` 후보 | CSV 범주 요약, 기존 ERP schema | `PENDING_VERIFICATION` |
| 내·외부 기생충 예방 | 원본 미확인 | 37–38 | 확인된 ERP 대응 field 없음 | CSV 열 범주/공란 요약 | `PENDING_VERIFICATION` |
| 계약 필수 확인·동의 | 각 질문의 정확한 문구 미확인 | 41–50의 2열 출력 다섯 쌍 | 항목별 별도 계약 evidence | CSV 구조 요약 | `PENDING_VERIFICATION` |
| 개인정보 처리 고지 | 원본 미확인 | 41–50 내 포함 여부 미확인 | 계약 동의와 분리된 notice evidence | CSV 구조 요약만으로 항목 특정 불가 | `PENDING_VERIFICATION` |
| 사진·영상 홍보 선택 동의 | 원본 질문 문구 미확인 | 51 | `photoMarketing`, 기본 false | CSV 구조 요약 | `PENDING_VERIFICATION` |
| 마케팅 수신 선택 동의 | 원본 질문 없음/미확인 | 별도 열 확인 안 됨 | `marketingMessages`, 기본 false | CSV 구조 요약 | `PENDING_VERIFICATION` |
| 전자서명 | 원본 질문 문구 미확인 | 52 | 별도 signature reference | CSV 구조 요약, Tally signature product docs | `PENDING_VERIFICATION` |
| 서명자 성명 | 원본 질문 문구 미확인 | 53 | 별도 signer metadata | CSV 구조 요약 | `PENDING_VERIFICATION` |

CSV에 응답이 공란인 37–38열은 실제 화면의 조건식이나 해당 질문의 필수 설정이 확인되지 않아 `PENDING_VERIFICATION`이다. 정상적인 조건부 미노출/미응답으로 분류하지 않는다.

### 중복 연락처 처리 규칙

| 항목 | CSV 관찰 | 로컬 판정 규칙 |
|---|---|---|
| 보호자 휴대전화 (5, 54열) | 앞 열 공란, 뒤 열에 값 존재 | 출처가 검증되지 않은 단일 값은 `SINGLE_VALUE_SOURCE_UNVERIFIED`; 자동 선택/운영 매핑 금지 |
| 비상연락처 (6, 55열) | 앞 열 공란, 뒤 열에 값 존재 | 동일하게 출처가 검증되기 전까지 보류 |
| 두 열 모두 같은 비공란 값 | CSV 응답 의미만 동일 | 값 쌍은 일치하나 출처 미검증이면 `SAME_VALUE_SOURCE_UNVERIFIED`, 사용할 값은 반환하지 않음 |
| 두 열의 값이 다름 | 잠재 충돌 | `CONFLICT`; 직원/운영자 확인 전 차단 |
| 두 열 모두 공란 | 미수집 | `REQUIRED_VALUE_MISSING`; 실제 필수 여부도 확인 필요 |
| 연락처 자료형 | CSV parser 입력 | 항상 문자열로 보존하고 숫자 형변환 금지(선행 0 보존) |

원본 연락처 값, Submission ID, Respondent ID, 서명 URL 및 서명자 성명은 저장소·로그·보고서에 기록하지 않는다. CSV 진단 결과는 상태 코드와 집계만 반환한다.

## MVP 4.2 — Tally 편집 설정 증거 대조

### 증거 접근 결과

이번 실행 환경에는 Tally 편집 화면 캡처나 권한 있는 설정 export가 없다. 저장소에서도 해당 증거 파일을 찾지 못했다. 제공된 공개 폼 주소는 웹 열람 도구에서 접근 불가로 반환됐으며, 연결된 앱 도구 중 Tally 편집기 접근 기능도 확인되지 않았다. 인증 시도나 우회는 하지 않았다.

따라서 이번 단계에서 `VERIFIED_FROM_TALLY_EDITOR`로 승격한 설정은 **0개**다. 기존 51열 Google Sheets manifest는 정확한 헤더 순서만 증명하며 Tally 질문 ID, 필드 유형, 필수 설정 또는 분기 규칙의 근거가 아니다. 55열 CSV 관찰도 편집기 설정 증거와 구분한다.

### 질문 및 조건부 설정 상태

아래 항목은 검증 체크리스트다. 실제 질문 ID, 표시 조건, 필수 조건 및 필드 유형은 확인할 근거가 없어 계속 `PENDING_VERIFICATION`이다. 표시 조건과 상세 응답 필수 조건은 별도 확인해야 한다.

| 논리 항목 | 필드 유형 | 필수 여부 | 표시 조건 | 상세 필수 조건 | 증거 상태 |
|---|---|---|---|---|---|
| 보호자 이름·연락처·비상연락처 | `PENDING_VERIFICATION` | `PENDING_VERIFICATION` | 해당 없음/미검증 | 해당 없음/미검증 | `PENDING_VERIFICATION` |
| 반려견 기본정보 | `PENDING_VERIFICATION` | `PENDING_VERIFICATION` | 해당 없음/미검증 | 해당 없음/미검증 | `PENDING_VERIFICATION` |
| 실제 물림 이력 | `PENDING_VERIFICATION` | `PENDING_VERIFICATION` | `PENDING_VERIFICATION` | `PENDING_VERIFICATION` | `PENDING_VERIFICATION` |
| 공격 시도 | `PENDING_VERIFICATION` | `PENDING_VERIFICATION` | `PENDING_VERIFICATION` | `PENDING_VERIFICATION` | `PENDING_VERIFICATION` |
| 자원 방어 | `PENDING_VERIFICATION` | `PENDING_VERIFICATION` | `PENDING_VERIFICATION` | `PENDING_VERIFICATION` | `PENDING_VERIFICATION` |
| 사람 접촉 거부 | `PENDING_VERIFICATION` | `PENDING_VERIFICATION` | `PENDING_VERIFICATION` | `PENDING_VERIFICATION` | `PENDING_VERIFICATION` |
| 분리불안 | `PENDING_VERIFICATION` | `PENDING_VERIFICATION` | `PENDING_VERIFICATION` | `PENDING_VERIFICATION` | `PENDING_VERIFICATION` |
| 질병 및 복용약 | `PENDING_VERIFICATION` | `PENDING_VERIFICATION` | `PENDING_VERIFICATION` | `PENDING_VERIFICATION` | `PENDING_VERIFICATION` |
| 알레르기 | `PENDING_VERIFICATION` | `PENDING_VERIFICATION` | `PENDING_VERIFICATION` | `PENDING_VERIFICATION` | `PENDING_VERIFICATION` |
| 최근 이상 증상 | `PENDING_VERIFICATION` | `PENDING_VERIFICATION` | `PENDING_VERIFICATION` | `PENDING_VERIFICATION` | `PENDING_VERIFICATION` |
| 유치원 생활 주의사항 | `PENDING_VERIFICATION` | `PENDING_VERIFICATION` | `PENDING_VERIFICATION` | `PENDING_VERIFICATION` | `PENDING_VERIFICATION` |
| 예방접종 및 기생충 예방 | `PENDING_VERIFICATION` | `PENDING_VERIFICATION` | 해당 없음/미검증 | 해당 없음/미검증 | `PENDING_VERIFICATION` |

### 동의와 서명 설정 상태

| 항목 | 확인해야 할 설정 | 응답 의미/증거 상태 |
|---|---|---|
| 계약 조항 | 질문 ID, 유형, 필수 여부, 제출 응답 토큰 | `PENDING_VERIFICATION` |
| 사고 책임 안내 | 질문 ID, 유형, 필수 여부, 제출 응답 토큰 | `PENDING_VERIFICATION` |
| 안전정보 사실기재 | 질문 ID, 유형, 필수 여부, 제출 응답 토큰 | `PENDING_VERIFICATION` |
| 응급진료 | 질문 ID, 유형, 필수 여부, 제출 응답 토큰 | `PENDING_VERIFICATION` |
| 개인정보 수집·이용 | 질문 ID, 유형, 필수 여부, 제출 응답 토큰 | `PENDING_VERIFICATION` |
| 사진·영상 홍보 | 질문 ID, 선택 항목 여부, 비동의 토큰 | `PENDING_VERIFICATION`; 기본값은 계속 false |
| 마케팅 수신 | 별도 항목 존재 여부 | 확인된 항목 없음; 생성하지 않으며 기본 false |
| 전자서명 및 서명자 | 질문 ID, Tally 필드 유형, 내보낸 값의 증거 보존 형식 | `PENDING_VERIFICATION` |

다섯 계약·안전·개인정보 동의 쌍은 각각 독립된 후보로 유지한다. 실제 토큰과 출력 쌍 의미를 확인하기 전 자동 병합이나 동의 완료 판정은 금지한다. 서명값의 존재만으로 전자서명 필드 유형 또는 보존 가능한 서명 증거임을 확정하지 않는다.

### 합성 테스트 및 게이트

합성 회귀 테스트는 헤더 후보와 질문 ID/유형/필수성의 pending 상태, 10개 조건부 상세 후보의 미확정 상태, 5개 동의 그룹의 독립성, 사진·영상 동의와 마케팅 기본값 분리, 서명 필드 유형 미확정을 검증한다. 이 테스트는 실제 Tally 설정 검증이 아니다. 운영 adapter, 접수 저장, 자동 동기화 및 배포는 계속 차단한다. 69단계 TEST 원장 초기화 B와 배포 C는 미승인 상태를 유지한다.

## MVP 4.3 — 사용자 제공 편집기 캡처 검토 계약

이번 작업에서 캡처 원본은 실행 환경에 없었다. 아래 설정은 사용자가 10장 캡처를 검토해 전달한 요약으로부터 옮겼으며 상태는 `USER_PROVIDED_EDITOR_SCREENSHOT_REVIEW`다. Codex가 캡처를 직접 확인한 `VERIFIED_FROM_TALLY_EDITOR` 항목은 0개다. 질문 ID는 생성하지 않았고 모든 질문 ID와 Sheets 교차 매핑은 `PENDING_VERIFICATION`이다.

설정 계약에는 기본 질문 14개, 조건부 상세 11개, 독립 필수 동의 5개, 사진·영상 응답 1개, Signature/서명자 2개로 총 33개 항목 정의를 기록했다. 이 중 직접 검증 완료 항목은 0개이며, 사용자 제공 캡처 요약에 근거한 상태 기록이다. 필수라고 명시된 제약은 다섯 체크박스, 사진·영상 질문, Signature, 서명자 입력 총 8개다. 나머지 질문의 유형과 필수 여부는 미확정이다.

### 행동·공격성·건강 질문

| 항목 | 캡처 검토 요약의 선택지 | 질문 ID / 필드 유형 / 기본 필수 여부 |
|---|---|---|
| 실제 물림 이력 | 없음 / 있음 | `PENDING_VERIFICATION` |
| 공격적으로 달려들거나 물려고 한 이력 | 없음 / 있음 | `PENDING_VERIFICATION` |
| 다른 개 접근 시 경계 행동 | 없음 / 가끔 있음 / 자주 있음 | `PENDING_VERIFICATION` |
| 자원 방어 | 없음 / 있음 / 잘 모르겠음 | `PENDING_VERIFICATION` |
| 다른 개와의 사회성 | 편안함 / 경계 후 적응 / 회피·두려움 / 쉽게 흥분·공격 / 경험 거의 없음 | `PENDING_VERIFICATION` |
| 사람 접촉·안아 올리기 거부 | 없음 / 있음 | `PENDING_VERIFICATION` |
| 분리불안 행동 | 없음 / 있음 / 잘 모르겠음 | `PENDING_VERIFICATION` |
| 현재 질병, 복용약, 알레르기, 최근 7일 증상 | 각각 없음 / 있음 | `PENDING_VERIFICATION` |
| 예방접종 | 완료 / 미완료 / 잘 모르겠음 | `PENDING_VERIFICATION` |
| 유치원 생활 주의사항 | 없음 / 있음 | `PENDING_VERIFICATION` |
| 기생충 예방 | 내·외부 모두 / 내부만 / 외부만 / 예방하지 않음 / 잘 모르겠음 | `PENDING_VERIFICATION` |

### 조건부 표시 규칙 11개

사용자가 제공한 캡처 검토 요약에 따른 표시 조건이다. 표시 조건은 문서화했지만 상세 질문의 필수 여부는 확인된 정보가 없어 별도 `PENDING_VERIFICATION`으로 둔다. `잘 모르겠음`은 `없음`으로 정규화하지 않는다.

| # | 상세 입력 표시 조건 | 상세 필수 여부 |
|---:|---|---|
| 1 | 실제 물림 이력 = 있음 | `PENDING_VERIFICATION` |
| 2 | 공격 시도 이력 = 있음 | `PENDING_VERIFICATION` |
| 3 | 자원 방어 = 있음 | `PENDING_VERIFICATION` |
| 4 | 사람 접촉 거부 = 있음 | `PENDING_VERIFICATION` |
| 5 | 분리불안 = 있음 | `PENDING_VERIFICATION` |
| 6 | 현재 질병 = 있음 | `PENDING_VERIFICATION` |
| 7 | 복용약 = 있음 | `PENDING_VERIFICATION` |
| 8 | 알레르기 = 있음 | `PENDING_VERIFICATION` |
| 9 | 최근 7일 이상 증상 = 있음 | `PENDING_VERIFICATION` |
| 10 | 유치원 생활 주의사항 = 있음 | `PENDING_VERIFICATION` |
| 11 | 기생충 예방 = 내·외부 모두 OR 내부만 OR 외부만 | `PENDING_VERIFICATION` |

다른 개 접근 시 경계 행동과 사회성 질문에는 이번에 제공된 조건부 상세 규칙이 없다. 별도 분기를 추가하지 않았다. 기생충 예방 질문은 기존 Sheets 51열 manifest에서 대응 열이 확인되지 않았다. manifest를 바꾸거나 다른 열에 연결하지 않고 Sheets 제출 매핑은 보류한다.

### 동의·홍보·서명

| 논리 항목 | 캡처 검토로 기록한 설정 | 남은 미확정 사항 |
|---|---|---|
| 이용계약서 제1~8조 | 필수 독립 체크박스 | 질문 ID, Sheets 응답 토큰 |
| 물림사고·손해배상 안내 | 필수 독립 체크박스 | 질문 ID, Sheets 응답 토큰 |
| 과거 이력·건강정보 사실기재 | 필수 독립 체크박스 | 질문 ID, Sheets 응답 토큰 |
| 응급진료·비용 부담 | 필수 독립 체크박스 | 질문 ID, Sheets 응답 토큰 |
| 개인정보 수집·이용 | 필수 독립 체크박스 | 질문 ID, Sheets 응답 토큰 |
| 사진·영상 홍보 | 필수 응답, 동의함 / 동의하지 않음; 거부는 입소 승인 차단 사유가 아님 | 질문 ID, Sheets 응답 토큰 |
| 전자서명 | Signature 입력란, 필수 | 질문 ID, 원본 형식·저장 위치·접근·보존 정책 |
| 서명자 성명 | 별도 입력란, 필수 | 질문 ID 및 구체적인 필드 유형 |

계약 버전은 1.0, 시행일은 2026-12-07로 기록했다. 실제 Sheets 응답 토큰이 대조되지 않았으므로 다섯 필수 동의를 `accepted=true`로 해석하지 않는다. 사진·영상 거부 응답은 정상적인 선택으로 취급하고 승인 차단과 연결하지 않는다. 별도 마케팅 수신 동의는 만들지 않는다.

읽기 전용 설정 계약은 [`tally-editor-settings.contract.js`](../guardian-auth-server/tally-editor-settings.contract.js)에 별도 정의했다. 합성 규칙 평가 함수는 표시 조건의 예시만 평가하고 `operationalValidationEnabled`를 false로 유지한다. 이는 실제 Tally 제출 검증 또는 운영 연동이 아니다.

## MVP 4.4 — 실제 Sheets 단일 응답의 익명 형식 관찰

승인 범위에서 메타데이터를 1회 확인하고, `시트1!A1:AY2`만 2회 읽었다. 첫 번째 범위 응답은 로컬 상태 요약 조립 과정의 오류로 결과를 출력하지 않고 폐기했으며, 두 번째 읽기에서 원문 없는 요약을 만들었다. 두 응답 모두 파일·로그·테스트 fixture에 저장하지 않았고 fingerprint, ERP 접수, 자동 동기화는 호출하지 않았다. 실제 Sheet write는 0건이다.

51개 헤더가 기존 manifest와 순서·문자열 기준 51/51 일치했고 데이터 행은 1건이었다. 이는 Sheets 열 위치와 기존 헤더 manifest의 일치만 확인한다. Tally 내부 질문 ID는 0개 확인됐고 운영 입력 매핑은 활성화하지 않았다.

| 영역 | 단일 응답 관찰(원문 비기록) | 해석 한계 |
|---|---|---|
| 제출/응답자 식별 열 | 둘 다 `PRESENT` | ID 값과 안정성은 미기록/미검증 |
| 보호자 및 비상연락처 (D:G) | 4개 모두 `PRESENT`, 비어 있지 않은 값 유형은 `STRING` | 응답 내용과 신원은 검증하지 않음 |
| 반려견 정보 (H:O) | 7개 `PRESENT`, 1개 `EMPTY`; 존재 값은 `STRING` | 필수성은 미검증 |
| 행동·건강·주의사항 (P:AL, 23개 위치) | 15개 `PRESENT`, 8개 `EMPTY`; 존재 값은 모두 `STRING` | 선택 응답의 의미는 원문 비기록으로 판정하지 않음 |
| 조건부 상세 후보 10개 | manifest 위치 22·35는 `PRESENT`, 나머지 8개는 `EMPTY`; 존재 값은 `STRING` | 조건부 규칙의 실제 충족/필수 여부를 이 응답 하나로 검증하지 않음 |
| 필수 동의 5쌍 (39:48) | 10개 열 모두 `PRESENT`, 존재 값은 `STRING`; 각 response 후보에서 비어 있지 않은 문자열 토큰을 1회 관찰 | 5개 토큰 모두 `OBSERVED_IN_SINGLE_TEST_RESPONSE`; 의미 및 전 제출 공통성 미확정, 자동 승인 금지 |
| 사진·영상 동의 (49) | `PRESENT`, `STRING`, 비어 있지 않은 문자열 토큰 1회 관찰 | 동의/거부 중 무엇인지는 상태 결과에 노출하지 않고 의미도 미확정 |
| 전자서명 참조 (50) | `PRESENT`, `STRING`, `NON_URL_STRING` | 서명 원본·법적 효력·보존성·접근 권한 미검증 |
| 서명자 성명 (51) | `PRESENT` | 이름 값은 출력/기록하지 않음 |

동의 각 쌍의 첫 번째/두 번째 열은 manifest의 statement/response 후보 구분을 사용했지만 이는 헤더 기반 후보 역할이지 질문 ID나 원본 webhook 증거 확인이 아니다. 모든 동의 의미는 `PENDING_VERIFICATION`, `accepted` 판정은 null/차단 상태다. 사진·영상 응답도 한 건의 문자열 유형만 확인했으며 동의와 거부 양쪽을 검증하지 않았다.

기생충 예방 문항에 대응하는 열은 51열 manifest에서 확인되지 않았다. 55열 CSV와 혼합하지 않았고 Sheets 매핑은 `SHEETS_MAPPING_PENDING`으로 유지한다. 원문 값 및 URL을 외부화하지 않는 분류 계약과 합성 검증은 [`tally-editor-settings.contract.js`](../guardian-auth-server/tally-editor-settings.contract.js)에 있으며 운영 adapter에 연결하지 않았다.

## MVP 4.7 — 51열·53열 스키마 호환성

2026-11-29 읽기 전용으로 원본 `시트1!A1:AY1`과 개발용 `시트1!A1:BA1` 헤더만 대조했다. Metadata에서 원본 탭은 51열, 개발 탭은 53열임을 확인했다. 응답 행은 읽지 않았다. 원본 51열 manifest는 변경하지 않았다.

비교 결과는 다음과 같다.

| 위치 | 확인 결과 | 의미 |
|---|---|---|
| 1–36 | 6·10·14열을 제외하고 순서와 문자열 일치 | 6열은 비상연락처 문구(개발용은 끝의 마침표 없음), 10열은 생년월일 안내 문구, 14열은 털 색상 문구 차이 |
| 개발용 37 | 기생충 예방 상태 질문 | `parasitePreventionStatus` 후보 |
| 개발용 38 | 예방약 제품명·마지막 투여일 자유입력 질문 | `parasiteMedicationAndDate` 후보. 제품명과 날짜를 자동 분리하지 않음 |
| 원본 37–51 / 개발용 39–53 | 정확한 순서·문자열 대응 | 원본 기생충 삽입 전 구간이 두 열 이동 |

[`tally-admission-schemas.js`](../guardian-auth-server/tally-admission-schemas.js)는 `LEGACY_51`과 `PARASITE_53` 스키마를 별도로 정의한다. 전체 헤더의 정확한 순서·문자열·열 수가 맞는 경우만 인식하고 혼합, 미지정, 중복, 재정렬, 누락 또는 추가 열은 fail-closed 처리한다. 공통 필드를 기존 ERP 후보 이름으로 정규화하지만 운영 adapter에 연결하지 않는다.

51열 응답의 기생충 정보는 `NOT_COLLECTED_IN_SCHEMA`로 반환한다. 이는 빈 응답, `예방하지 않음`, `잘 모르겠음`과 구분된다. 53열에서는 두 값을 각각 별도로 보존하며, 38열 자유입력은 원문 그대로 유지하고 파싱 결과를 만들지 않는다. 다섯 필수 동의는 각기 독립된 statement/response 후보로 유지하고 `accepted`를 미확정으로 둔다. 사진·영상 동의 거부는 허용하며 승인 판단에 영향을 주지 않는다. 진단 DTO는 응답 원문, 서명 참조, 서명자 이름을 포함하지 않는다.

헤더 대조는 두 파일 metadata 조회 후 헤더 범위만 읽어 수행했다. 원본 헤더 범위는 2회, 개발 헤더 범위는 3회 읽었고, Sheets 쓰기 및 응답 데이터 조회는 0회다. 실제 개발용 헤더는 manifest에 반영했지만 실제 응답과 운영 의미는 검증하지 않았다. 동의 토큰, Tally 질문 ID, 조건부 규칙, 서명 보존 의미 및 자동 접수는 계속 `PENDING_VERIFICATION`/BLOCKED다.

## MVP 4.8 — 후행 빈 셀과 연결 대상 게이트

행 정규화기는 51/53열 헤더를 먼저 정확히 판별한다. 응답 배열은 스키마 폭보다 짧을 때 후행에만 빈 문자열을 채우며 중간 공란 위치를 그대로 보존한다. 과도한 폭이나 배열이 아닌 입력은 차단하고 원본 배열을 변경하지 않는다. `rowCoverage`에는 반환 열 수, 정규화 열 수, 보정 수 및 `OMITTED_BY_API_NOT_CONFIRMED_EMPTY` 증거 상태가 들어간다. 안전 진단은 반환된 공란을 `EMPTY`, API가 생략한 후행 셀을 `NOT_RETURNED_TRAILING_CELL`로 분리한다.

스키마 정의에는 스프레드시트 ID를 두지 않고 별도 연결 allowlist에서 원본 읽기 전용과 개발 검증용 대상을 구분한다. `validateTallySheetsConnection`은 연결 대상과 헤더 스키마 결과를 별도로 반환한다. 원본 대상에는 51열만, 개발 검증 대상에는 53열만 허용하므로 원본에서 53열이 나타나거나 ID와 스키마 조합이 달라지면 차단한다. ID만 맞거나 헤더만 맞아도 접수 처리 권한이 생기지 않으며 `operationalProcessing`은 항상 BLOCKED다.

이 동작은 합성 fixture에서만 검증했다. Sheets 호출, 응답 행 조회, 저장 또는 자동 전환은 수행하지 않았다.

## MVP 4.9 — 개발 응답 동의·서명 증거 관찰

개발용 spreadsheet의 metadata와 헤더+지정 응답 1행만 읽었다. 53개 헤더는 `PARASITE_53` manifest와 일치했고 지정된 제출 행 1건을 확인했다. 해당 범위는 3회 조회했으며 첫 2회에서 결과를 요약하고, URL 형태 검토를 위해 동일한 한 행을 마지막으로 다시 읽었다. 응답값·식별자·토큰·URL은 출력하거나 파일에 저장하지 않았다. metadata 조회 1회, 범위 조회 3회, 쓰기 0회다.

필수 동의 5개 그룹 모두 설명·응답 후보 셀이 `PRESENT`였고 각 응답 후보는 길이 4의 문자열이었다. 토큰 문자열과 의미는 공개하지 않았고 모두 `MEANING_UNVERIFIED`로 유지했다. 따라서 `ACCEPTED_VERIFIED` 또는 `REJECTED_VERIFIED`로 정규화하지 않았다. 사진·영상 홍보 응답은 이 한 건에서 기존 선택지의 거부 문구와 일치했으며 상태는 `SINGLE_RESPONSE_DECLINE_TOKEN_MATCH`; `accepted`는 null, 입소 승인 영향은 없음이다. 단일 사례는 다른 제출의 토큰 일관성이나 양식 설정 검증을 대신하지 않는다.

서명 참조는 문자열, 길이 319, HTTPS URL 형태였다. query에 서명/접근 토큰 계열 이름과 일치하는 매개변수가 있었고 만료 관련 이름은 관찰되지 않았다. 이름과 값은 기록하지 않았다. URL을 요청하거나 다운로드하지 않았으며 실제 접근성, 유효성, 만료 정책, 원본 서명 파일 및 장기 보존 여부는 미확정이다. 서명자 이름은 `PRESENT`였고 원문은 출력하지 않았다.

기생충 상태·제품/투여일 후보 열은 모두 값이 있었지만 원문은 출력하지 않았고 제품명/날짜 파싱은 하지 않았다. 11개 조건부 상세 후보 중 10개는 Sheets 값이 비어 있고 기생충 상세 1개는 값이 있었다. controller 열은 모두 `PRESENT`였으나 Sheets는 질문 표시 여부를 제공하지 않으므로 실제 표시·미표시를 검증한 규칙은 0/11이다. 빈 응답을 미표시 증거로 해석하지 않았다. 운영 접수 및 동기화는 계속 BLOCKED다.

## 계약, 동의, 서명

- 41–50열은 열 쌍 다섯 개로 출력된다는 구조까지만 확인했다. 제목 또는 값 표현이 동일해 보이더라도 같은 Tally 내부 질문 ID라고 추정하지 않는다.
- 로컬 `normalizeConsentPairs`는 논리 동의 ID가 중복되면 차단하고, 매핑/응답 의미가 검증되지 않으면 `PENDING_VERIFICATION`을 반환한다. CSV 열 쌍의 원시 출력이 다르면 의미상 충돌로 단정하지 않고 `RAW_OUTPUTS_DIFFER_PENDING_SEMANTIC_VERIFICATION`으로 보류한다. 검증된 토큰을 적용한 후에만 의미상 충돌, 누락, 형식 오류를 구분한다.
- 51열 사진·영상 동의는 다른 동의와 별도다. 빈 값은 합성 진단에서만 기본 false다. 비어 있지 않은 값은 실제 응답 토큰 계약이 검증되기 전까지 의미를 해석하지 않는다.
- 별도 마케팅 동의 열은 확인되지 않았다. `marketingMessages`는 기본 false이며 동의 열을 만들어내지 않는다.
- 52열 서명 참조와 53열 서명자 이름은 계약 체크박스나 개인정보 고지로 대체하지 않는다. 로컬 검증기는 HTTPS reference 형식만 검사하며 실제 Tally 증거의 유효성을 판정하지 않는다. URL/원본 서명/이름을 반환하지 않는다. Tally의 URL 형식과 원본 증거 보존 정책은 미확정이다.
- 계약 동의와 개인정보 처리 고지는 별개 증거다. 실제 계약 v1.0 및 시행일 2026-12-07을 배포 문서와 대조하지 않았으므로 실제 `CONTRACTED` 전이는 계속 차단한다.
- 최초 방문 직원 신원확인은 Tally 제출과 독립된 이벤트이며 기존 workflow에서 별도로 유지한다.

## 제출 식별자와 자동 연결 방지

CSV 1열의 `Submission ID`는 candidate source ID다. Tally 공식 FAQ는 제출 ID를 현재 form submission의 고유 ID이며 각 제출마다 다르다고 설명하고, webhook example은 `data.submissionId`와 `data.responseId`를 포함한다. 이로써 일반적인 식별자 계약을 확인했지만, 해당 양식의 CSV/webhook 값 대조나 실제 form ID는 확인하지 않았다. [Tally FAQ](https://tally.so/help/faq), [Tally webhook payload example](https://tally.so/help/webhooks)

공식 webhook example에는 `eventId`, `eventType`, `data.formId`, `data.fields[]`의 `key`, `label`, `type`, `value`가 포함된다. `fields[].key`는 질문 식별자 후보 형태지만 실제 PRzER1의 key/label/type 및 조건부 설정은 여전히 `PENDING_VERIFICATION`이다. CSV 열 제목만으로 내부 key를 채우지 않는다.

공식 문서는 webhook signing secret을 켜면 `Tally-Signature` 헤더에 SHA-256 서명이 오며, 예제는 HMAC-SHA256 결과를 Base64로 비교한다. 예제는 parsed request body의 `JSON.stringify`를 서명 입력으로 사용한다. 동일 문서는 endpoint가 10초 내 2XX를 반환해야 한다고 하고, 미성공 응답 시 5분, 30분, 1시간, 6시간, 1일 후 재시도를 설명한다. 이 내용은 [Tally webhook 공식 문서](https://tally.so/help/webhooks)의 일반 동작이다. 현재 양식의 signing secret 활성화 여부, 실제 비밀 설정, webhook delivery/retry 상태는 읽지 않았고 변경하지 않았다.

Tally 공식 API 안내는 API 요청 인증으로 Bearer token을 요구한다고 설명한다. 이 자격증명은 요청하지 않았고 API 호출도 하지 않았다. 이 공개 문서는 API token authentication과 webhook signature를 별도 방식으로 설명한다. [Tally API overview](https://tally.so/help/api)

로컬 `guardian-auth-server/tally-webhook-contract.js`는 위 문서 계약을 합성 payload로만 검사한다. signing secret은 함수 호출 시 전달해야 하며 저장소/환경설정에 넣지 않는다. 검증기에는 form-specific expectedFormId가 필수라 실제 formId가 확인되지 않으면 `TALLY_FORM_ID_PENDING`으로 차단한다. 이는 실제 webhook adapter, 실제 양식 인증 설정 또는 운영 준비를 의미하지 않는다.

서버 발급 `applicationId`는 source submission ID와 별도다. 실제 adapter는 서명 검증 및 allowlisted form ID 일치 후 source ID를 workflow에 전달해야 한다. 동일 source ID와 동일 canonical payload는 기존 신청을 반환하고, 내용이 바뀌면 충돌로 차단한다. 공식 재시도 시간표는 문서화됐지만 해당 form의 delivery 설정/실제 동일 payload 재전송은 확인하지 않았다.

보호자 이름·전화번호나 Respondent ID만으로 기존 ERP 고객을 자동 연결하지 않는다. 최초 방문 때 인증된 직원이 신원을 확인하는 기존 분리 workflow를 유지한다.

## 로컬 파서와 합성 검증

`guardian-auth-server/tally-admission-csv.js`는 RFC4180 따옴표/쉼표를 처리하고 55열과 이 문서에 명시된 실제 확인 헤더 위치만 검사한다. 열 4–40 및 41–50의 개별 제목은 실제 입력에서 제공되지 않아 synthetic placeholder로 만들지 않았고, 운영 매핑도 하지 않는다. 파서는 원본 응답값 대신 익명화된 상태만 반환한다.

`guardian-auth-server/tally-admission-csv.fixture.cjs`는 가상 식별자/응답값과 명시적인 synthetic 열 제목만 사용한다. 실제 원본 CSV는 저장하지 않았다. 합성 테스트는 정상 폭/헤더, malformed CSV, 연락처 중복(일치/충돌/누락/단일), 선행 0 보존, 동의 쌍 충돌·중복, 선택 동의 기본 false, 서명 참조 누락/형식, 기생충 공란의 미확정 처리, 결과 개인정보 비노출을 확인한다.

CSV parser 검증은 Tally webhook payload 검증과 별개다. 실제 webhook API/auth, 질문 ID, 필수 및 조건부 규칙은 모두 `PENDING_VERIFICATION`이다.

## MVP 4 — Google Sheets 접수 계약

이번 Codex 세션은 원본 spreadsheet의 metadata와 헤더 범위 `시트1!A1:AY1`만 읽었다. 원본 제목과 tab/sheetId, timezone/grid 폭을 확인했고 51개 헤더가 manifest와 51/51 exact match 했다. 응답 데이터 행은 읽지 않았다. per-column ERP 후보는 확인된 헤더 문구에서 도출했지만 Tally question IDs, response types, requiredness, conditional logic 및 승인된 ERP binding은 `PENDING_VERIFICATION`이다.

55열 CSV parser와 구분되는 `guardian-auth-server/tally-admission-sheets.js`의 get-only adapter 및 51열 합성 테스트를 추가했다. 헤더는 입력된 정확한 51개 manifest와 순서/중복을 검증하고, 명시적으로 검증된 binding만 허용한다. adapter는 고정 원본 ID와 `시트1!A:AY` 읽기 범위만 요청하며 원장 쓰기 API를 제공하지 않는다. 실제 API client/credential/scheduler는 연결하지 않았다.

`Submission ID` 기반 지문 비교는 pure helper에서 keyed HMAC으로 동일 ID·동일 내용 재전송과 내용 충돌을 분리한다. 영속 cursor, 재시도 저장소, intake workflow 연계 및 신규 접수 저장은 구현/활성화하지 않았다. 실제 승인/계약 완료는 계속 차단되고 모든 normalized intake는 `NEEDS_REVIEW`다. 39–48열은 5개의 개별 동의 후보 쌍으로 나누지만 응답 의미는 pending이다. AW 사진·영상 선택 동의는 기본 false, 별도 마케팅 수신 열은 발견되지 않았다. 열 37–38은 기생충 관련이 아니라 유치원 생활 주의사항이다.
