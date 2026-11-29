# MVP 4 — Tally 연결 Google Sheets 접수 계약

## 근거 및 상태

연결된 Google Sheets를 통해 파일 메타데이터와 `시트1!A1:AY1` 헤더만 읽었다. 메타데이터 제목은 `멍더랜드 입소 신청 및 이용계약서`였고, `시트1` 탭(sheetId 0), 51열, 1,000행, Etc/GMT 시간대를 확인했다. 헤더 범위는 51개 셀을 반환했으며 저장소의 exact-order manifest와 비교해 51/51 일치했다. 응답 데이터 행은 조회하지 않았다. 열 위치는 Tally 내부 질문 ID가 아니다.

기존 CSV 내보내기는 55열 계약이고 이 문서는 51열 Google Sheets 계약이다. CSV parser와 Sheets adapter는 별도 모듈이며, 두 형식 간 위치 호환이나 자동 변환을 가정하지 않는다.

| 시트 열 | 실제 헤더에서 확인한 구간 | ERP 후보 | 현재 판정 |
|---|---|---|---|
| A:C | 제출 ID, 응답자 ID, 제출 시각 | sourceSubmissionId, 수신 시각 후보 | 구조는 제공 근거, 실제 헤더/ID 안정성은 `PENDING_VERIFICATION` |
| D:G | 보호자 이름, 연락처, 비상연락처, 관계 | guardianName, phone, emergencyPhone, relationship | 개별 헤더 및 필수 여부 `PENDING_VERIFICATION` |
| H:O | 반려견 기본 정보 | dogName, breed, birthDate, sex, neutered, weight 후보 | 열별 의미/타입/필수 여부 `PENDING_VERIFICATION` |
| P:AA | 행동·공격성 질문 및 상세 응답 | bite/aggression/resource guarding 등 후보 | 조건식 및 조건부 필수 여부 `PENDING_VERIFICATION` |
| AB:AJ | 질병, 약물, 알레르기, 최근 증상, 예방접종 | health, medication, allergy, recentSymptoms, vaccination 후보 | 개별 열/조건 규칙 `PENDING_VERIFICATION` |
| AK:AL (37–38) | 유치원 생활 주의사항과 구체적 내용 | daycareCautions, daycareCautionDetails | 헤더 문자열 및 순서는 `VERIFIED_FROM_SHEETS`; 필수/조건 규칙 `PENDING_VERIFICATION` |
| AM:AV | 계약·사고·고지·개인정보 동의 관련 열 | 개별 contract/privacy evidence 후보 | 의미별 매핑 및 동의 표현 `PENDING_VERIFICATION`; 합치지 않음 |
| AW | 사진·영상 홍보 선택 동의 | photoMarketing | 빈 값은 false. 실제 선택 문구/토큰은 `PENDING_VERIFICATION` |
| AX:AY (50–51) | 신청 내용을 확인하고 서명한다는 문구, 서명자 성명 | signatureEvidenceCandidate, signerName | 헤더 문자열/순서는 `VERIFIED_FROM_SHEETS`; AX의 Tally field type/서명 증거 보존성 `PENDING_VERIFICATION`; 개인정보 값 반환/로그 금지 |

51개 원문 헤더와 열별 ERP 후보는 [`tally-admission-sheets.manifest.js`](../guardian-auth-server/tally-admission-sheets.manifest.js)의 `HEADER_MANIFEST.columns`에 순서대로 고정했다. 헤더 문구가 확인되어도 내부 Tally question ID, 응답 타입, 필수 여부, 조건식 및 실제 응답 토큰은 확인된 것이 아니다. 각 항목의 `mappingStatus`는 `HEADER_CONFIRMED_CANDIDATE`, Tally ID는 `PENDING_VERIFICATION`이다.

39–48열은 5개 별도 논리 동의 항목(계약 조항, 사고 책임 안내, 안전정보 사실기재, 응급진료, 개인정보 수집·이용)으로 후보 분류했다. 각 2열 쌍은 문구가 대응되는 별도 출력 열로 보존하며 값 의미·중복 출력 여부를 아직 검증하지 않았으므로 자동 병합하거나 동의 승인으로 정규화하지 않는다.

별도 마케팅 수신 열은 제공된 구조에서 확인되지 않았으므로 존재를 가정하지 않는다. 접수 결과에서는 기본 false로 둔다. 계약 동의와 개인정보 처리 고지는 분리한다. 사진·영상 선택 동의도 필수 계약 동의와 분리한다.

## 읽기 전용 adapter

`guardian-auth-server/tally-admission-sheets.js`는 명시적인 `get` 전용 reader port만 받아 허용된 원본 spreadsheet ID와 `시트1!A:AY` 범위를 요청한다. adapter에는 append/update/delete 메서드나 credential 생성이 없다. 이 모듈은 실행 시 외부 접근을 하지 않으며, 실제 reader 연결과 스케줄 등록은 없다.

헤더 manifest는 정확히 51개의 비어 있지 않은 고유 헤더를 순서 그대로 비교한다. 이번 헤더 읽기로 exact manifest를 고정했지만, 열별 binding은 승인된 ERP 매핑과 질문 설정 검증이 추가되어야 활성화된다. 따라서 실응답 정규화는 계속 fail-closed다. Google Sheets 값 응답은 끝의 빈 셀을 생략할 수 있어 행을 51칸까지 채우되 51열 초과는 거부한다.

정규화 결과는 필수값 누락을 식별하되 항상 `NEEDS_REVIEW`이며 승인/계약완료 상태 전이는 노출하지 않는다. 조건부 규칙은 편집 설정에서 검증된 구성만 적용한다. 미검증 조건은 `PENDING_VERIFICATION`으로 남는다. 서명 URL과 서명자 값은 diagnostics의 정규화 결과에 포함하지 않고 존재/형식 상태만 제공한다. 원시 행을 로그에 출력하지 않는다.

`Submission ID`는 A열의 정확 ID 후보로만 다루고 서버 `applicationId`와 구분한다. `fingerprintSheetsSubmission`은 원본 행을 외부 노출하지 않는 keyed HMAC-SHA256 지문으로 만들며, production 호출에는 외부 비밀 관리에서 주입되는 키가 필수다. 키를 설정 파일/저장소에 두지 않는다. 동일 ID·동일 지문은 `DUPLICATE_UNCHANGED`, 동일 ID·다른 지문은 `CONFLICT_CHANGED_CONTENT`다. 이 단계에는 영속 cursor/repository가 없으므로 재시도 위치와 중복 결과를 운영 수준으로 보장하지 않는다. 처리 실패 행은 별도 승인된 영속 상태 저장소가 정해지기 전까지 자동 재시도 대상이라고 주장하지 않는다.

## 원본 증거와 Tally webhook의 차이

Sheets 값은 Tally가 기존 연결을 통해 내보낸 현재 셀 값과 열 제목을 제공할 수 있지만, 원본 webhook의 event envelope, `data.fields[].key`, event ID, 서명 헤더 검증, 전달·재시도 메타데이터를 증명하지 않는다. AX 전자서명 셀의 URL/값만으로 원본 서명 증거 또는 보존 가능한 서명 바이너리라고 단정하지 않는다. 기존 webhook verifier는 별도 합성 계약 모듈이며 Sheets parser와 결합하지 않는다.

## MVP 4.1 — 단일 테스트 응답 상태 진단

연결된 읽기 전용 조회로 `A1:AY2`를 총 2회 확인했다. 첫 조회는 로컬 manifest 전달 검증이 중단되어 결과를 진단하지 않고 폐기했으며, 두 번째 조회에서 헤더 51/51 일치와 응답 1행을 상태로 진단했다. 두 조회 모두 지정 범위만 요청했다. 응답 셀 원문은 저장소·로그·보고서에 기록하지 않았고 진단 결과에는 존재/형식 상태만 남겼다.

| 항목 | 진단 상태 |
|---|---|
| Submission ID / Respondent ID | 둘 다 `PRESENT`; 값 자체는 비노출 |
| 제출 시각 | `PRESENT`, ISO 형식 `FORMAT_VALID` |
| 보호자 이름·연락처·비상연락처·관계 (D:G) | 모두 `PRESENT`; 필수성/검증됨 여부는 판단하지 않음 |
| 반려견 이름·품종·생년/입양일·성별·중성화·체중 (H:M) | 모두 `PRESENT`; 필수성은 별도 정책으로 미확정 |
| 행동/건강/주의사항 (P:AL) | P, R:T, U:W, X, Z, AB, AD, AF, AH:AK는 `PRESENT`; Q, S, Y, AA, AC, AE, AG, AL은 `EMPTY` |
| 조건부 상세 | 빈 상세는 발견됐으나 실제 표시 조건 미검증이므로 모든 상세 검증 상태 `PENDING_VERIFICATION`; 오류로 단정하지 않음 |
| 다섯 동의 쌍 (39:48) | 각 쌍의 두 출력 열 모두 `PRESENT`; 형식/동의 의미 모두 `PENDING_VERIFICATION` |
| 사진·영상 동의 (49) | `PRESENT`; 선택 의미 `PENDING_VERIFICATION` |
| 별도 마케팅 동의 | 확인된 열 없음; 기본 false |
| 전자서명 참조 (50) / 서명자 (51) | 참조 `PRESENT`, field type/format `PENDING_VERIFICATION`; 서명자 `PRESENT` |

진단은 상태 전용 projection으로 처리되며 제출/응답자 ID, 이름, 연락처, 조건부 응답, 동의값, 서명 URL은 DTO에 포함하지 않는다. 지문 계산, 저장소 호출, workflow 호출, cursor 기록, 원장 쓰기는 수행하지 않았다. `diagnoseSheetResponseRow`와 `createReadOnlySheetsResponseDiagnostic`는 동일 경계를 로컬 합성 테스트로 확인한다. actual connector payload는 로컬 파일이나 프로세스 인수로 전달하지 않고 도구 실행 안에서 상태로 축약했다.

## 테스트와 게이트

`guardian-auth-server/tally-admission-sheets.test.js`는 합성 헤더/행만 쓴다. 헤더 폭·순서·누락·중복·추가 열, 필수값, 조건부 상세, 동의 미확정, 서명 정보 비노출, 정확 ID replay/conflict, 허용된 GET 범위, 쓰기 port 차단을 검사한다. 실제 sheet를 호출하지 않는다.

다음 단계에서는 Tally 편집 화면 또는 권한 있는 설정 export로 question ID, 응답 타입, 필수성, 조건식 및 동의 토큰을 확인해야 한다. 주기 실행, cursor 저장, 실패 재시도, 접수 저장 포트와 권한 주체는 별도 설계/승인 후에만 추가한다. 개발 테스트용 별도 spreadsheet도 쓰기 승인 전까지 수정하지 않는다. 69단계 TEST 원장 초기화 B와 Apps Script 배포 C는 미승인 상태를 유지한다.

## MVP 4.2 — 편집기 설정 검증 게이트

이번 작업 환경에서 Tally 편집기 캡처, 권한 있는 설정 export 또는 편집기 연결 도구를 찾지 못했다. 공개 폼 링크도 웹 도구에서 열리지 않았다. 그러므로 질문별 Tally ID·필드 유형·필수 여부, 조건부 표시/필수 조건, 다섯 동의 토큰, 사진·영상 동의 의미, 서명 필드 유형은 모두 `PENDING_VERIFICATION`이다. 51열 manifest는 보존했으며 헤더 증거를 편집기 설정 증거로 승격하지 않았다.

`tally-admission-sheets.test.js`의 추가 합성 테스트는 설정이 없는 상태에서 어떤 항목도 검증 완료로 오인하지 않도록 검사한다. 상세 체크리스트와 범주별 상태는 [`tally-admission-field-mapping.md`](tally-admission-field-mapping.md)의 MVP 4.2 절을 참고한다. 실제 Tally 설정 검증 및 운영 연동은 BLOCKED로 유지한다.

## MVP 4.3 — 사용자 제공 편집기 검토 요약

사용자가 10장 캡처를 확인해 제공한 설정 요약은 별도 [`tally-editor-settings.contract.js`](../guardian-auth-server/tally-editor-settings.contract.js)에 `USER_PROVIDED_EDITOR_SCREENSHOT_REVIEW`로 기록했다. 캡처 원본을 이 실행 환경에서 직접 확인하지 않았으므로 `VERIFIED_FROM_TALLY_EDITOR`로 표시하지 않는다. 기존 51열 헤더 manifest와 순서는 변경하지 않았다.

설정 계약에 33개 항목 정의(기본 질문 14, 조건부 상세 11, 동의 5, 홍보 응답 1, 서명/서명자 2)를 두었다. Codex 직접 확인 기준으로 검증 완료 항목은 0개다.

설정 계약은 11개 조건부 표시 규칙, 다섯 독립 필수 동의, 필수 응답인 사진·영상 선택(거부는 승인 차단 안 함), 필수 Signature 및 서명자 입력을 나타낸다. 조건부 상세 필수 여부, 내부 질문 ID, Sheets 응답 토큰, Signature 원본 형식과 보존·접근 방식은 계속 `PENDING_VERIFICATION`이다. 기생충 예방 질문은 현재 51열 manifest와 대응 관계가 확인되지 않아 연결하지 않는다. 합성 테스트만 수행하며 실제 제출 validator는 활성화하지 않는다.

## MVP 4.4 — 실제 응답 관찰 결과

사용자가 지정한 A1:AY2 범위의 실제 읽기 전용 관찰에서 헤더 51/51 일치, 응답 1행을 확인했다. 메타데이터 1회, 값 범위 2회 읽기 요청이 발생했다. 첫 값 범위 결과는 로컬 요약 코드 오류로 폐기했고, 두 번째 결과만 비식별 상태로 요약했다. 값 원문, 토큰 문자열, 식별자, 서명 참조를 저장·출력하지 않았으며 쓰기/ERP 저장은 0건이다.

다섯 동의 response 후보와 사진·영상 응답은 모두 단일 응답에서 비어 있지 않은 문자열이었다. 토큰 의미와 제출 간 일관성은 확인되지 않아 동의 완료를 정규화하지 않는다. Signature 후보는 문자열이지만 HTTPS URL이 아닌 `NON_URL_STRING`으로 분류되었다. 이는 원본 형식, 접근·보존, 법적 유효성 증거가 아니다. 조건부 상세 후보 중 2개 위치에서 문자열 응답이 있었고 8개는 비어 있었으나, 표시·필수 규칙의 정합성은 확정하지 않았다. 기생충 예방은 매핑할 헤더가 없어 `SHEETS_MAPPING_PENDING`이다. 세부 집계는 [`tally-admission-field-mapping.md`](tally-admission-field-mapping.md)의 MVP 4.4 절을 참고한다.

51열 manifest는 수정하지 않았다. 51개 헤더의 위치 일치와 Tally question ID 기반 운영 매핑은 구분되며, 내부 질문 ID 확인 및 실제 선택지별 제출 검증 전까지 운영 연동은 BLOCKED다.

## MVP 4.7 — 버전 분리형 51열·53열 호환성

원본 및 개발용 spreadsheet의 metadata와 첫 번째 헤더 행만 조회했다. 원본은 `시트1` 51열, 개발용은 `시트1` 53열이었다. 원본 헤더 범위 조회 2회, 개발용 조회 3회이며 응답 행은 읽지 않았다. 실제 헤더 비교 결과 1–36열은 6·10·14열의 문구 차이를 제외하고 일치했고, 개발용 37·38열은 기생충 예방 상태와 예방약 제품명·마지막 투여일 질문이었다. 원본 37–51열은 개발용 39–53열과 정확히 대응했다.

새 `tally-admission-schemas.js`는 두 전체 스키마만 허용하는 순수 로컬 계약이다. 정확한 헤더 폭·순서·문자열 비교를 통과하지 못하면 `TALLY_SHEETS_SCHEMA_UNKNOWN`으로 차단한다. 51열에서는 기생충 데이터를 `NOT_COLLECTED_IN_SCHEMA`로 표현해 응답 공란/부정/불명과 구별한다. 53열의 두 기생충 값을 분리해 보존하되 자유입력 제품명·날짜는 자동 파싱하지 않는다. 두 스키마 모두 다섯 동의 그룹을 독립적으로 유지하고 미확정 토큰을 승인 처리하지 않는다. 사진·영상 거부는 보존되며 입소 승인 영향은 없다. 진단 결과에는 원문 동의값, 서명 참조, 서명자 값이 포함되지 않는다.

이 모듈은 현재 read-only 운영 adapter와 접수 저장에 연결되지 않았다. 헤더 비교 외 실제 응답 의미, Tally 내부 질문 ID, 조건부 규칙 및 서명 원본 보존은 계속 미확정이며 운영 연동은 BLOCKED다.

## MVP 4.8 — 후행 셀 및 대상 ID 별도 검증

행 길이가 각 schema 폭보다 짧으면 normalization은 후행에만 빈 문자열을 보충한다. 내부 빈 값 위치와 입력 배열은 보존한다. 진단 DTO는 `returnedCellCount`, `normalizedColumnCount`, `paddedTrailingCellCount`를 제공하고 반환된 공란과 `NOT_RETURNED_TRAILING_CELL`을 구분한다. 생략된 값을 실제 사용자가 비워 제출했다고 해석하지 않는다. 지나치게 긴 응답과 비배열 입력은 fail-closed다.

스키마는 헤더만으로 판별하고 연결 설정은 원본 읽기 전용 ID와 개발 검증 전용 ID를 별도로 검증한다. ID·스키마 짝이 허용 목록과 맞지 않는 경우 자동 전환하지 않으며, 두 검사 결과를 독립적으로 반환한다. 현재 구현의 운영 접수 상태는 어떤 조합에서도 BLOCKED다. 이 변경은 로컬 합성 검증이며 실제 Sheets 행 읽기나 운영 adapter 변경은 하지 않았다.

## MVP 4.9 — 개발 제출의 동의·서명·조건부 증거

개발용 시트의 exact 53-column manifest 및 지정된 한 응답 행만 상태 진단했다. 동의 5그룹 각각 설명/응답 셀이 존재했고 응답은 모두 길이 4의 문자열이었다. 원문 토큰은 출력·보존하지 않았고 5그룹 모두 `MEANING_UNVERIFIED`, `accepted=null`이다. 사진·영상 값은 단일 응답에서 거부 선택지와 일치했으며 이 샘플의 거부로만 기록한다. 홍보 거부는 입소 승인에 영향을 주지 않는다.

서명 셀은 길이 319의 HTTPS URL 형태였고 서명/접근 토큰 계열 query-name 여부만 true, 만료 관련 query-name 여부는 false로 분류했다. query 이름/값과 URL은 기록하지 않았고 URL 접근·다운로드를 하지 않았다. 이 관찰은 서명 유효성, 링크 만료 조건 부재, 소유권 또는 장기 보존성을 입증하지 않는다.

11개 조건부 상세 중 Sheets 응답값은 10개 공란, 기생충 상세 1개 존재였다. 모든 controller 후보는 값 존재 상태였으나 시트는 실제 질문 표시 여부를 기록하지 않으므로 조건 충족/미충족과 표시 상태는 전부 미확정이다. 개인정보 원문을 제외한 상태 진단만 남겼으며 실제 범위 조회는 메타데이터 1회와 지정 헤더+단일 행 3회, 쓰기는 0회다. Tally 설정 및 webhook은 호출하거나 변경하지 않았다.
