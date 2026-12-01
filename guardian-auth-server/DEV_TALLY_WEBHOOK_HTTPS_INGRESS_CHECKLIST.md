# 멍더랜드 DEV Tally HTTPS 수신 전 보안 점검

상태: **BLOCKED / DESIGN ONLY (2026-12-01)**. 운영용 양식, 운영 데이터, Cloud Run, Firestore 문서, Secret Manager, Google Cloud Storage를 생성·수정하지 않았습니다.

## 확인한 사실
- 2026-12-01 사용자 노트북 테스트: **846/846 PASS**, DEV Firestore 읽기 전용 점검에서 `DEV_FIRESTORE_READ_REACHABLE_ONLY`, `writes:0`.
- 현재 `guardian-auth-server/local-server.js`는 `127.0.0.1:8787`에만 바인딩하고, 보호자·직원·공동사업자 개발용 경로를 함께 제공함. **인터넷에 그대로 공개하거나 Cloud Run으로 복제 배포 금지**.
- DEV Tally 입소 신청서 `https://tally.so/r/OQGrdk`의 내부 `data.formId`는 공개 페이지 소스에서 확인한 `F1Q94W`. Share slug `OQGrdk`와 혼동 금지.
- `dev-tally-webhook-verifier.js`는 서명된 **전달**만 확인. `dev-tally-webhook-replay-ledger.js`는 이벤트와 제출 ID의 해시 **두 문서**만 트랜잭션에 기록; 원본 제출내용/정확한 계약문구/서명 이미지를 보관하지 않음. 실제 데이터베이스 연결 없음.
- `dev-tally-ingress-dry-run.js`는 분리된 독립 검증 함수이며 어떤 웹서버에도 등록되지 않았음. 정확한 개발용 Cloud Run Host, 경로, POST, JSON, 바이트 상한, 공식 HMAC 서명, 내부 form ID를 확인함. 모든 정당한 서명 이벤트도 **HTTP 503**으로 반환하는 합성 사전검증 전용 함수이며 **절대 실제 Tally 웹훅 엔드포인트에 연결 금지**.

## 별도 수신 서비스에 필요한 구성
1. **외부 HTTPS 수신점:** 새 DEV 전용 Cloud Run 서비스 *한 개*를 별도로 사용. 해당 서비스는 입소 웹훅 경로만 제공하며 운영용 관리자/예약/출석/결제 API를 절대로 포함하지 않음. Tally는 Google IAM ID 토큰을 발급하지 않으므로 공개 HTTPS 호출 자체는 허용하고, 서버가 `Tally-Signature` HMAC 및 내부 `F1Q94W` 검사로 요청 본문을 인증해야 함. 공식 문서: https://docs.cloud.google.com/run/docs/triggering/webhooks , https://tally.so/help/webhooks
2. **별도 런타임 서비스 계정:** 운영용과 무관한 DEV 전용 식별자, 서비스 계정 JSON 키 파일 없이 Cloud Run 서비스 아이덴티티(ADC) 활용. Firebase Auth 조회만 가능한 기존 계정을 웹훅 쓰기 계정으로 재사용하지 않음. Owner/Editor 등 광범위한 권한 금지.
3. **비밀키:** Tally에서 DEV 입소 양식에만 적용되는 웹훅 서명 비밀키와 별도의 ledger-HMAC 비밀키. 각각 Secret Manager로 관리하고 서비스 계정에 필요한 비밀 버전만 접근 허용. GitHub, Google Sheets, URL, 로그, 대화에 실제 비밀키를 기록하지 않음. https://docs.cloud.google.com/run/docs/configuring/services/secrets
4. **Firestore:** 고정 DEV 프로젝트 `mungtheland-guardian-test` 및 대상 DB의 IAM·권한 범위 확인; `dev_tally_webhook_events_v1`와 `dev_tally_webhook_submissions_v1`의 원자적 **create-only** 기록이 가능한지 *합성 실증*하기 전에는 쓰기 미검증 상태. 현재 단순 읽기 성공으로는 쓰기 권한 및 트랜잭션 성공을 확인할 수 없음.
5. **가장 중요한 미완료 의존성 — 원본 보존:** 현재 중복 방지 기록은 해시뿐임. 이를 썼다고 Tally에 HTTP 2xx를 보내면 서명된 원본 제출내용을 잃을 수 있음. **HMAC 검증된 실제 이벤트의 원본 바이트 및 제출 당시 계약 전문/동의 문구/서명 파일 참조 또는 원본**을 안전한 독립 저장소에 보존하고, 저장 결과를 재조회·검증한 뒤에만 완료 응답(2xx)을 허용할 것. 실패/불확실한 결과에는 완료 응답을 보내지 말고 별도 조정 절차로 관리.
6. **응답·재시도:** 공식 Tally는 2xx 응답을 10초 이내에 요구하며 실패 시 재시도. 재시도 시 중복 이벤트를 이중 기록/발급하지 않도록 이벤트+제출 ID를 원자적으로 보호. `503`을 반환하는 dry-run 코드를 **실제 Tally에 연결하면 불필요한 재시도가 발생하므로 배포 금지**.
7. **개인정보:** 서명 원본, 보호자 정보, 질병·예방접종 등 응답 내용을 요청/오류/접근 로그로 남기지 않음. 필요한 원본 저장소는 전용 접근 권한·보관기간·삭제절차·접근감사 적용. 기존 개발 계약서 v1.0/v1.1 및 **2026-12-07 시행일** 정합성 문제를 먼저 해소하고, 2026-12-01 과거 제출 `o9JOLlM`은 당시 계약 전문이 검증되기 전 승인 처리 금지.
8. **재정 영향:** Cloud Run·Secret Manager·Firestore·Cloud Storage 신규 자원은 과금/정책 영향이 있을 수 있으므로 배포·버킷 잠금·서비스 계정/권한 부여 전 사업자 승인과 비용·보관정책 확인 필요.

## 이번에 구현한 드라이런 불변조건
- 모듈: `guardian-auth-server/dev-tally-ingress-dry-run.js` 및 테스트
- 입력: 개발용 Tally 서명 비밀키(합성값), 예정 DEV 전용 Cloud Run Host, 정확한 HTTP 메서드/경로/헤더 및 한도 내 Buffer
- 허용 경로: `/webhooks/dev/mungtheland-intake`; 그 외 404
- 메서드: POST만 검사, 그 외 405
- `Host`: 명시된 DEV 전용 `*.run.app` 호스트와 불일치 시 403 (**호스트 검사는 HMAC의 대체 수단이 아님**)
- `Content-Type`은 JSON만, `rawBody` 최대 256 KiB
- Tally 서명/양식 불일치 시 401/403; 서명 일치해도 503 (`DEV_WEBHOOK_DURABLE_RECEIPT_NOT_CONNECTED`)
- **항상** `writes:0`, `webhookDeliveryAcknowledged:false`, `archiveWriteAuthorized:false`, `paymentEligible:false`, `passIssuable:false`
- 실제 Node.js 수신 HTTP 서버의 스트림 용량 제한, Cloud Run 인증 설정, secret binding, 실제 replay transaction 연결은 미구현. 이 함수가 존재한다는 이유로 실제 ingress 배포가 안전하다고 판단하지 말 것.

## 격리된 PC 테스트
```powershell
cd "$HOME\mungtheland-contract-check"
git status --short
git fetch origin feature/dev-contract-archive-design
git switch --detach origin/feature/dev-contract-archive-design
cd .\guardian-auth-server
node --test .\dev-tally-ingress-dry-run.test.js
npm.cmd test
```

예상: 기존 846개 + 신규 9개 = **855개**. 실제 개발 서버/운영용 Tally/결제 승인 및 발급은 건드리지 않음.


## 2026-12-01 현재 ADC 호출자·GCS 버킷 읽기 전용 감사 추가

이번 단계 신규 코드:
- `dev-tally-cloud-readonly-audit.js` 및 `.test.js`: 개발 프로젝트 `mungtheland-guardian-test`의 정확히 지정된 단일 GCS 버킷과 기존 Firestore 고정 문서를 조회하는 순수 오케스트레이션. 올바른 프로젝트·기본 Firestore DB·ADC 비밀키 파일 미사용·에뮬레이터 미사용 등 기존 `dev-webhook-firebase-readiness.js`의 환경 검사를 재사용.
- `dev-tally-cloud-readonly-check.js`: 로컬에서 한 번 실행하는 진단 CLI. Firebase Admin SDK로 기존 고정 경로 `dev_tally_webhook_readiness_v1/connectivity-probe`를 **한 번 읽기**; googleapis의 Cloud Storage JSON API `buckets.get` 및 `buckets.testIamPermissions`만 사용함. 버킷을 생성·변경·목록 검색하지 않고 리소스 IAM 역할·서비스 계정을 부여·수정하지 않음.
- 버킷 이름은 `MD_DEV_TALLY_RECEIPT_BUCKET` 환경변수에서, 검증 대상 Google Cloud 프로젝트 번호는 `MD_DEV_TALLY_PROJECT_NUMBER` 환경변수에서 **각각 독립적으로 입력받는다**. 둘 중 하나라도 설정되지 않았다면 GCS 접근을 하지 않고 `DEV_CLOUD_GCS_BUCKET_CONFIG_MISSING`을 보고. 운영 버킷명을 임의로 대입하거나 추측하지 말 것.
- 버킷 이름 패턴: `mungtheland-dev-tally-receipts-*`. 메타데이터에서 이름·프로젝트 번호·uniform bucket-level access·public access prevention=enforced·잠긴 retention policy·최소 30일을 검사. **기술적 최소 30일은 계약 종료 후 법정 보관기간의 판단이 아니며**, 정책 잠금은 되돌리기 어려우므로 사전 승인 없이 생성/설정하지 않음.
- `buckets.testIamPermissions`는 **현재 ADC 호출자**가 그 버킷에 가진 권한만 보고한다. `storage.objects.get/create` 존재 여부와 `storage.objects.delete/update`, `storage.buckets.update/delete/setIamPolicy` 등 과도할 수 있는 권한 관측 여부만 bool로 반환. 이는 Firestore에 쓰기 권한이 있다는 뜻도, 향후 별도 Cloud Run 웹훅 **서비스 계정**에 같은 권한이 있다는 뜻도 아님. 실제 쓰기·Secret Manager·IAM 정책 전체 검증 미진행.
- 정상 검증 분기에서도 결과는 반드시 `status:DEPLOYMENT_BLOCKED`, `deploymentAllowed:false`, `runtimeServiceIdentityVerified:false`, `runtimeIamVerified:false`, `firestoreWriteVerified:false`, `gcsLiveWriteVerified:false`, `writes:0`.
- 현재 **개발 전용 GCS receipt 버킷과 프로젝트 번호는 별도로 제공·검증된 적 없음**. 사용자 PC에서 지정하지 않은 상태로 실행하면 Firestore 읽기 여부만 확인하고 버킷 미설정으로 차단되는 것이 정상. 이 결과로 운영/DEV 버킷을 만들어서는 안 됨.
- 점검에 외부 Cloud API **읽기 요청은 발생**할 수 있으며 소량의 과금이 있을 수 있다. 문서 조회나 IAM 권한 확인만 하며 개인정보·서명 원문·비밀키·버킷명·프로젝트 번호를 결과에 출력하지 않음.

외부 참조: [Cloud Storage buckets.get](https://docs.cloud.google.com/storage/docs/json_api/v1/buckets/get), [buckets.testIamPermissions](https://docs.cloud.google.com/storage/docs/json_api/v1/buckets/testIamPermissions), [Firestore server IAM](https://firebase.google.com/docs/firestore/security/iam).

Windows 격리 테스트 및 선택적 읽기 진단:

```powershell
cd "$HOME\mungtheland-contract-check"
git status --short
git fetch origin feature/dev-contract-archive-design
git switch --detach origin/feature/dev-contract-archive-design
cd .\guardian-auth-server
node --test .\dev-tally-cloud-readonly-audit.test.js
npm.cmd test
$env:GOOGLE_CLOUD_PROJECT = "mungtheland-guardian-test"
node .\dev-tally-cloud-readonly-check.js
```

예상 전체 테스트: 기존 932 + 신규 **14** = **946**. 버킷 환경변수 미설정 시 마지막 명령은 `DEV_CLOUD_GCS_BUCKET_CONFIG_MISSING`을 출력하면서도 `deploymentAllowed:false`를 유지해야 한다. `GOOGLE_APPLICATION_CREDENTIALS`나 서비스 계정 JSON 키를 새로 만들거나 입력하지 말 것.

현재 권장 순서: (1) 소스 및 단위 테스트 (2) Firestore 읽기 전용 진단 (3) **별도로 승인된 DEV 버킷이 존재하는 경우에만** 독립적으로 검증한 이름과 프로젝트 번호를 지정한 IAM 메타데이터 조회 (4) 실제 Cloud Run 서비스 계정 권한·Secret Manager·실제 트랜잭션·버킷 보존정책·보호자 계약 원본 정책을 별도로 검증. 이 단계에서는 **어떤 리소스도 생성 또는 잠금하지 않는다**.
