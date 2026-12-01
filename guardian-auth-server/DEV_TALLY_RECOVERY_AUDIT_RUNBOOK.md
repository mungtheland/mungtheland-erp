# DEV Tally 웹훅 GCS·Firestore 장애 복구 읽기 전용 진단

상태: **합성 테스트 전용 / 배포 전 검증 / 2026-12-01**. 운영용 Tally 양식 `PRzER1`, 개발용 Tally 양식 `OQGrdk`, 사용자 데이터, 버킷, Firebase 및 Cloud Run 설정 변경 없음.

## 1. 구현 경계

- 새 파일: `dev-tally-receipt-recovery-audit.js`, `dev-tally-receipt-recovery-audit.test.js`.
- `createDevTallyReceiptRecoveryAudit`는 **이미 서명된 DEV Tally 이벤트를 전달받았다는 전제**하에 해당 사건에 대한 GCS 원본 보관 상태와 Firestore 중복 방지 기록의 쌍을 진단한다. 검사 과정에서도 Tally HMAC 서명을 자체 검증하며 다른 form ID는 거절한다.
- 고정 DEV 프로젝트 `mungtheland-guardian-test`, Firestore `(default)`, 내부 Tally Form ID `F1Q94W`.
- 전용 GCS receipt port에서 정확한 `eventId` 및 `submissionId`, canonical payload 길이와 SHA-256을 기준으로 `verifyStored`를 수행한다.
- Firestore 기록은 기존 `dev_tally_webhook_events_v1`, `dev_tally_webhook_submissions_v1` 컬렉션의 HMAC 키와 payload key를 **기존 writer와 동일하게 계산**해서 두 문서를 비교한다. `db.runTransaction(fn,{readOnly:true})`로 일관된 조회를 시도하고 다른 문서를 검색하거나 변경하지 않는다. 공식 Node Firestore API의 ReadOnlyTransactionOptions를 사용한다.
- 저장소 또는 DB에 쓰기 **전혀 없음**. 어떤 결과든 `NEEDS_REVIEW`, `readOnly:true`, `writes:0`, `ackAllowed:false`, `automaticReplayAllowed:false`, `contractSignedVerified:false`, `paymentEligible:false`, `passIssuable:false`를 반환한다.
- 서명 이미지 원본/제출 당시 정확한 계약문구/법적 동의는 검증하지 않는다. 보존된 Tally JSON 이벤트는 서명 완료된 계약서가 아니다.

## 2. 진단 결과별 처리 원칙

| 진단 코드 | 의미 | 다음 조치 |
|---|---|---|
| `DEV_RECOVERY_RECEIPT_AND_LEDGER_CONSISTENT_AUDIT_ONLY` | 해당 서명 이벤트의 GCS canonical 원본과 Firestore 이벤트·제출 2개가 일치 | 일관성 확인만, 자동 ACK/승인 불가 |
| `DEV_RECOVERY_RECEIPT_ONLY_REDELIVERY_REQUIRED` | GCS 원본은 확인되지만 Firestore 키가 둘 다 없음 | 신규 인증된 재전송·복구 절차 필요; 직접 쓰기 금지 |
| `DEV_RECOVERY_LEDGER_WITHOUT_VERIFIED_RECEIPT` | Firestore 기록 쌍은 있으나 GCS 원본 검증 실패 | 원본 누락·손상 가능성 조사, ACK 금지 |
| `DEV_RECOVERY_BOTH_NOT_VERIFIED` | 두 기록 모두 확인되지 않음 | Tally 인증 원본을 별도 절차로 다시 확보 |
| `DEV_RECOVERY_PARTIAL_LEDGER_REQUIRES_REVIEW` | GCS는 정상, Firestore에 한 문서만 존재 | 자동 정정 금지, 원자성·권한·손상 조사 |
| `DEV_RECOVERY_PARTIAL_LEDGER_AND_RECEIPT_UNVERIFIED` | Firestore 한쪽만 있으며 GCS도 검증 실패 | 양쪽 저장소 모두 조사 |
| `DEV_RECOVERY_LEDGER_CONFLICT_REQUIRES_REVIEW` | GCS는 정상, Firestore 해시/유형/타임스탬프 불일치 | 동일 ID 충돌 또는 변조 조사 |
| `DEV_RECOVERY_LEDGER_CONFLICT_AND_RECEIPT_UNVERIFIED` | GCS와 Firestore 모두 정합성 실패 | 격리/보안 검토 필요 |
| `DEV_RECOVERY_LEDGER_READ_UNAVAILABLE` | Firestore 읽기 오류·미확인 결과 | 재조회/권한/장애 확인, 정상 판단 금지 |
| `DEV_RECOVERY_SOURCE_NOT_AUTHENTICATED` | 유효하지 않은 Tally 서명·다른 양식 | 저장소 조회 자체를 차단 |

**중요:** 복구 감사는 원본 데이터가 존재한다는 *판정*만 내릴 뿐, 보존 서비스의 권한이나 감사 로그를 검증하는 실증이 아니다. 결과에 원본 응답/보호자 개인정보/비밀키/서명 이미지/URL은 담지 않는다.

## 3. 아직 별도 확인해야 할 실증

- 기존 887 PASS는 합성 Node.js 테스트 통과이며, 2026-12-01 실제 Firebase 점검은 **읽기 접근만** 확인. GCS 객체 생성, Firestore 트랜잭션 기록, Tally 실웹훅, 외부 HTTPS 수신과 장애 복구를 실증한 것은 아니다.
- 실제 수신 전에는 Cloud Run 별도 서비스와 제한된 IAM, Secret Manager, 실패·재시도 경보, 저장소 보존 기간(계약 종료일 기준 2년 별도 검토), 독립된 계약 원문·서명 보존 계획이 필요.
- 소스 이벤트 원문은 JSON canonical 데이터이므로 계약서 버전 1.0/1.1 간 불일치나 2026-12-07 시행일 문제를 해결하지 않는다.
- GCS와 Firestore는 단일 원자적 트랜잭션으로 합쳐지지 않는다. 감사를 통해 중간 상태를 파악하고 운영자가 검증된 복구를 별도로 수행해야 한다.

## 4. Windows 분리 테스트 작업 폴더

```powershell
cd "$HOME\mungtheland-contract-check"
git status --short
git fetch origin feature/dev-contract-archive-design
git switch --detach origin/feature/dev-contract-archive-design
cd .\guardian-auth-server
node --test .\dev-tally-receipt-recovery-audit.test.js
npm.cmd test
```

예상 전체: 기존 887개 + 신규 16개 = **903개**.


## 5. 장애 분류 및 배포 전 소스 감사 (합성 검증)

추가된 구성:
- `dev-tally-recovery-operator-policy.js`: 기존 읽기 전용 복구 진단 10개 코드에 대해 현장 대응 유형과 조사 우선순위를 분류. 결과에는 이벤트 ID, 제출 ID, 개인정보, 원본 요청·HMAC 키를 포함하지 않음. 미상 코드와 모순된 증거는 일괄 `UNVERIFIED_DIAGNOSTIC`으로 차단.
- `dev-tally-recovery-operator-policy.test.js`: 분류 결과, 충돌 및 증거 필드 모순, 개인정보 비노출, ACK/재전송/복구/발급 미승인 검증.
- `dev-tally-predeploy-repo-audit.js`: 현재 브랜치의 7개 파일만 읽는, 배포 **불가**를 전제로 한 정적 경계 점검. 기존 로컬 서버의 루프백 바인딩, 웹훅 어댑터 비연결, 테스트 실행 설정, 쓰기 옵션 비활성화, 웹훅 503 차단 경로 및 GCS/Firestore 안전 마커가 있는지만 점검. 문자열 존재 여부 검사는 보안 심사·IAM 검증·실제 부하/복구 실증을 대신할 수 없음.
- `dev-tally-predeploy-repo-check.js`: 단발성 로컬 읽기 전용 점검 CLI. 실행 결과가 `DEV_PREDEPLOY_SOURCE_CHECKS_ONLY`여도 `status:DEPLOYMENT_BLOCKED`와 `deploymentAllowed:false`를 유지. 오류/불일치 시 코드 2로 종료하며, 클라우드 호출·파일 쓰기·서비스 배포를 하지 않음.
- `dev-tally-predeploy-repo-audit.test.js`: 실제 로컬 소스 경계 검사 1건과 합성 악의적 변경 시나리오. 단위 테스트 통과는 소스의 일부 안전 마커 확인일 뿐, 인프라 실증은 아님.

복구 운영 규칙:
| 진단 조건 | 운영자 대응 분류 | 허용 범위 |
|---|---|---|
| GCS·Firestore 둘 다 일치 | `AUDIT_CONSISTENT_ONLY` | 기록만 확인, HTTP ACK 및 계약/결제 자동 승인 불가 |
| GCS만 검증 | `MANUAL_RECOVERY_REVIEW` | 인증된 Tally 원본/재전송 이력 확인 후 별도 승인 절차 |
| Firestore 기록만 검증 | `MANUAL_INTEGRITY_REVIEW` | 원본 유실·변조 가능성 조사, 자동 재저장 금지 |
| Firestore 한쪽만 있음 | `MANUAL_INTEGRITY_REVIEW` | 원자성·권한·기록 손상 조사 |
| 해시·식별자 충돌 | `SECURITY_INVESTIGATION` | 별도 보안 조사, overwrite/병합 금지 |
| DB 읽기 실패 | `READ_ONLY_RECHECK_REQUIRED` | 운영자 확인 후 읽기 전용 재진단만 |
| 서명 출처 불명 | `REJECT_UNAUTHENTICATED_DELIVERY` | 추가 저장소 조회/자동 처리 금지 |

**주의:** 모든 분류는 `NEEDS_REVIEW`, `writes:0`, `ackAllowed:false`, `autoRepairAllowed:false`, `automaticRedeliveryAllowed:false`, `paymentEligible:false`, `passIssuable:false` 고정. 복구가 필요한 것으로 표시된다고 해서 자동 복구가 허용되는 것은 아님.

실제 배포 전 아직 완료되지 않은 핵심 과제: 별도 HTTPS Cloud Run 수신기, DEV 전용 비밀키·IAM, 독립 GCS 버킷 정책과 접근 제어, 실제 Firestore create-only 트랜잭션, Tally 실전송 인증, 정확한 계약서 전문/서명 보존과 1.0/1.1 버전·2026-12-07 시행일 문제, 개인정보 보관기간 및 삭제·알림·복구 절차 검토. Cloud Run·버킷 생성·정책 잠금·실제 수신 연결은 수행하지 않았음.

PowerShell 점검:

```powershell
cd "$HOME\mungtheland-contract-check"
git status --short
git fetch origin feature/dev-contract-archive-design
git switch --detach origin/feature/dev-contract-archive-design
cd .\guardian-auth-server
node --test .\dev-tally-recovery-operator-policy.test.js
node --test .\dev-tally-predeploy-repo-audit.test.js
npm.cmd test
node .\dev-tally-predeploy-repo-check.js
```

예상 전체 테스트: 기존 **903** + 신규 **15**(복구 규칙) + **14**(배포 전 소스 검사) = **932**. 정상 시 CLI에서도 `deploymentAllowed:false`가 출력되어야 함.
