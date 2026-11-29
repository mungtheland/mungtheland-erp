# MVP 5.3 — 계약 증거 보존 및 접수 복구 계약

## 범위

이번 단계는 순수 검증 계약과 합성 테스트만 구현했다. Google Drive, Tally, Google Sheets 호출·쓰기, 실제 서명 URL 접근, 파일 저장, 운영 adapter 활성화는 없다. `LEGACY_51` 및 `PARASITE_53` 헤더 기반 스키마 검증은 기존 `tally-admission-schemas.js`를 재사용하며 그 manifest와 기존 응답 정규화는 변경하지 않았다.

## 계약 증거 레코드

`guardian-auth-server/tally-intake-readiness.js`의 `CONTRACT_EVIDENCE_RECORD_FIELDS`는 논리 스키마 후보를 정의한다.

| 필드 | 목적 |
|---|---|
| contractId | ERP 내부 계약 식별자 |
| tallySubmissionId | 제출 시스템 원본 식별자 |
| submittedAt / submittedAtTimezone | 제출 시각과 명시적 시간대 |
| contractVersion / clauseVersion | 계약 문서와 조항 버전 |
| requiredConsentEvidence | 필수 동의 다섯 항목의 독립 증거 상태 |
| photoVideoConsentStatus | 홍보 선택 동의의 별도 상태 |
| signaturePreservationStatus | 아래 상태 열거형 |
| driveFileId / fileMimeType | 비공개 저장소 파일 참조와 형식 |
| fileSha256 | 저장된 원본 digest |
| preservedAt | 원본 보존 시각과 시간대 |
| integrityVerificationStatus | 저장본을 재검증한 결과 |

실제 데이터베이스 스키마나 Drive 속성을 생성하지 않는다. 제출 ID, 내부 식별자, Drive 파일 ID도 보고서·로그에 싣지 않는다.

## 서명 보존 상태 및 검증

지원 상태는 `NOT_REQUESTED`, `REFERENCE_ONLY`, `PENDING_PRESERVATION`, `PRESERVED`, `PRESERVATION_FAILED`, `INTEGRITY_FAILED`, `REVIEW_REQUIRED`다.

`PRESERVED`는 파일 ID, MIME 형식, SHA-256 digest, 시간대가 명시된 보존 시각, 신뢰된 verifier가 확인한 digest 일치가 모두 있을 때만 반환한다. 파일 ID만 있거나 digest가 없거나 맞지 않으면 보존 완료가 아니다. 해시 불일치는 `INTEGRITY_FAILED`, 다른 증거 누락은 `REVIEW_REQUIRED`로 분류한다. 평가 결과는 입력 파일 ID, MIME 원문, 해시를 반환하지 않는다. 이 검증기는 실제 파일의 digest를 계산하지 않고 원격 검증을 호출하지 않는다.

운영 권고는 비공개 Drive 폴더와 최소 권한, 공개 링크 금지, 계약·서명 접근 분리, 접근·변경 감사, 전송 및 저장 암호화, 저장 후 digest 재검증이다. MIME 허용 목록, 소유자/실행 주체, 공유 범위, 보존 기간 및 삭제 절차는 별도 보안·개인정보·법률 검토 후 확정한다. 파일 생성·업로드·다운로드·삭제는 구현하지 않았다.

## 51열·53열 처리 경계

- `LEGACY_51`: 기존 정확한 51열 header 계약을 그대로 사용하고 기생충 필드는 `NOT_COLLECTED_IN_SCHEMA`로 유지한다.
- `PARASITE_53`: 기존 53열 계약을 그대로 사용하고 기생충 상태와 자유입력 상세를 분리한다. 자유입력 텍스트의 제품명/날짜 분리는 계속 금지한다.
- 두 계약 모두 header 전체가 순서까지 정확히 맞아야 한다. 모르는/변경/재정렬 스키마는 차단한다.
- source binding 결과와 header 스키마 판정은 독립이며, 어느 한쪽만 맞아도 승인하지 않는다. 실제 운영 대상 sheet는 미승인 상태다.
- 기존 51열 행을 수정하거나 53열로 자동 변환하지 않는다.

## 제출 중복 및 접수 readiness

멱등성 키의 기본 후보 범위는 `sourceKey + exact tallySubmissionId`다. 콘텐츠 지문이 같은 기존 키는 `IDEMPOTENT_REPLAY`, 지문이 다르면 `CONFLICT`, 중복 저장 키 또는 비교 근거 누락은 `NEEDS_REVIEW`다. 실제 키 직렬화·비밀키·영속 인덱스는 확정/구현하지 않는다.

`evaluateIntakeReadiness()`는 승인 대상 source, 정확 스키마, 필수 필드, 동의 증거, 서명 보존, replay 결과, persistence 상태를 합성으로 검사한다. 모두 맞으면 `READY_FOR_REVIEW`까지만 가능하고 `operationalActivationAllowed`와 중복 생성은 항상 false다.

저장 실패 복구 계약:

- 쓰기 시작 전 실패: `FAILED_RETRYABLE`; 재시도 전 전체 입력·증거 재검증.
- 부분 저장: `NEEDS_REVIEW`; 자동 재시도·새 ID 발급·중복 저장 금지, 수동 대조 필요.
- 동일 제출+동일 지문: 기존 결과를 조회하는 멱등 replay; 새 계약 생성 금지.
- 동일 제출+다른 지문: `BLOCKED` conflict.
- 실패 위치나 기존 상태 불명: `NEEDS_REVIEW`; 자동 복구 금지.
- `COMPLETED`: 명시적 사람 검토 승인, 저장 commit 및 서명 보존 증거가 transition guard로 충족돼야 한다. 현재 영속 저장은 없으므로 이 상태를 실행하는 경로는 없다.

## 상태 전이

| 현재 상태 | 허용 다음 상태 | 조건/정책 |
|---|---|---|
| RECEIVED | VALIDATING, BLOCKED, FAILED_RETRYABLE | 입력을 검증 단계로 전달 |
| VALIDATING | EVIDENCE_PENDING, READY_FOR_REVIEW, BLOCKED, FAILED_RETRYABLE, FAILED_FINAL | READY는 검증·동의·서명 guard 모두 필요 |
| EVIDENCE_PENDING | VALIDATING, READY_FOR_REVIEW, BLOCKED, FAILED_RETRYABLE, FAILED_FINAL | 보완 후 전체 재검증; READY guard 동일 |
| READY_FOR_REVIEW | COMPLETED, BLOCKED | 완료는 검토 승인·저장 commit·서명 보존 guard 필요 |
| BLOCKED | VALIDATING, FAILED_FINAL | 정정된 증거 제출 후 재검증 또는 종결 |
| FAILED_RETRYABLE | VALIDATING, FAILED_FINAL | 쓰기 전 실패여야 하며 재검증 필요 |
| FAILED_FINAL | 없음 | terminal |
| COMPLETED | 없음 | terminal |

전이 함수는 허용되지 않은 이동 및 미충족 guard를 거부한다. 재시도 큐·저장소·외부 API는 없다.

## 검증 결과와 다음 운영 조건

합성 테스트는 서명 참조 전용, 불완전 보존, 일치/불일치 hash, 잘못된 MIME/시각, 동일/변경/중복 제출, 두 스키마 readiness, 미승인 source, 동의/서명 미확정, 저장 실패/부분 저장, 잘못된 상태 전이를 다룬다.

운영 접수는 계속 `BLOCKED`다. 다음 단계 전에는 실제 원본 스키마 결정, 운영 source 승인, Tally 질문·동의 의미 확인, 비공개 Drive 보존 계정/권한·MIME 정책 승인, 개인정보·법적 보존 및 삭제 정책, 개발 통합시험 승인, 저장소/멱등성/부분 실패 복구 구현 검토가 필요하다.

클라우드 읽기·쓰기, Tally 제출, Sheets 수정, Drive 파일 작업, Apps Script 배포는 각각 0회다.
