# DEV Tally 웹훅 원본 수신과 완료 응답 — 저장 우선 프로토콜

상태: **합성 코드 검증 전용 / 배포 금지** (2026-12-01). 이 문서는 실제 Tally, Firebase/Firestore, Google Cloud Storage, Cloud Run에 대한 연결 또는 신규 쓰기가 발생했다는 의미가 아닙니다.

## 목적과 경계

- 고정 개발용 Tally 내부 ID: `F1Q94W` (공유 URL `https://tally.so/r/OQGrdk`; 운영용 `PRzER1`과 별개)
- Tally 공식 웹훅 서명은 수신 JSON을 파싱해 `JSON.stringify(payload)`한 값의 HMAC-SHA256로 검사함. 전송 중 공백 등이 달라도 동일하게 서명된 내용을 동일한 **canonical payload**로 보관할 수 있음.
- canonical Tally 이벤트 원본을 보관하는 행위는 보호자가 제출 당시 읽은 **제1~8조 계약서 전문**, 동의 문구의 실제 노출, 서명 이미지의 원본 바이트, 신원 및 동의 유효성을 검증하는 행위와 **다름**.
- `dev-tally-durable-receipt-plan.js`: 이전의 서명 검증기와 트랜잭션 replay ledger를 결합하는 **합성 전용 오케스트레이터**. 실제 HTTP 핸들러, 실제 Cloud Storage/Firestore 어댑터, Cloud Run, 결제·발급 라우트에 연결하지 않았음.
- 기존 `dev-tally-ingress-dry-run.js`는 그대로 503을 반환하며, 이 계획의 합성 `simulatedHttpStatus:204`는 실제 서버의 HTTP 응답이 아님. `deliveryAcknowledged:false`는 성공 경로에서도 유지.

## 완료 응답 판단 순서

```text
Tally DEV 수신 (외부 서비스 아직 없음)
     |
     v
원본 HMAC + 내부 Form ID 및 제출/이벤트 ID 검증
     | 실패 -> 중지
     v
파싱 JSON의 canonical UTF-8 바이트와 SHA-256 산출
     |
     v
전용 불변 receipt store에 event/submission별 create-once
     | 이미 있음 -> 읽어서 원본 해시 대조
     | 저장결과 불명 -> 읽어서 존재/해시 재확인
     | 없음/불일치 -> 503에 해당, ACK 금지
     v
불변 저장소에서 원본 재조회 + 해시/길이 확인
     | 실패 -> ACK 금지, ledger 기록 시작하지 않음
     v
DEV Firestore 이벤트+제출 ID 두 키를 한 트랜잭션에 기록
     | 일치하는 중복 -> 인정 (쓰기 0)
     | 충돌/부분 기록/불명 -> ACK 금지
     v
불변 receipt 재조회 + 해시/길이 확인
     | 실패 -> ACK 금지
     v
합성 실행에서만 simulatedHttpStatus=204 / wouldAcknowledge=true
     |
     v
실제 2xx 응답 구현은 추가 보안·재해 복구 검증 후 별도 작업
```

**주의:** GCS와 Firestore 사이에는 원자적 트랜잭션이 없음. "GCS 원본만 저장됨" 또는 "Firestore 기록이 이미 완료됐는데 HTTP 응답이 사라짐" 상황은 오류가 아니라 **재조회·중복 감지를 통해 복구해야 하는 중간 상태**임. 원본이 보관되지 않은 상태에서 Firestore 확인만으로 완료를 응답해서는 안 됨. ACK 오류/타임아웃은 Tally 재시도를 유발함. 공식 문서: https://tally.so/help/webhooks

## 합성 결과 의미

- `PLAN_ONLY + DEV_DURABLE_CANONICAL_DELIVERY_PLAN_READY`: 합성 객체 저장소에서 canonical 원본/해시가 존재하며, Firestore 트랜잭션 모의 결과도 일치하고 사후 원본 읽기에도 성공. **실제 저장·전송 성공 아님**.
- `wouldAcknowledge:true`: 장차 배포할 적법한 수신기에서 2xx 응답을 고려할 **필요조건의 일부만** 모의로 충족함을 의미; 현재 실제 반환하는 HTTP 204가 아님.
- `DELIVERY_RECORDED` 성격의 결과에서도 `originalSignedContractArchived:false`, `submissionTermsCaptured:false`, `contractSignedVerified:false`, `paymentEligible:false`, `passIssuable:false`.
- 테스트 목은 원본 보관 및 Firestore 트랜잭션의 격리·중복 의미를 검증하지만 클라우드 API의 원자적 성질, IAM, 망 접근, 과금, 영속성은 실증하지 못함.

## 실제 구현 시 미충족 조건

1. **전용 Tally receipt GCS 어댑터** 필요: 기존 `dev-contract-gcs-archive-store.js`는 계약서 원본 저장용 경로이므로 Tally 웹훅 canonical JSON에 재사용하지 말 것. 전용 `createOnce`는 GCS의 `ifGenerationMatch:0`, 버전/생성번호 고정, 비공개·보관정책, 충돌 시 byte/hash read-back을 강제해야 함. 공식 GCS 사전조건: https://docs.cloud.google.com/storage/docs/request-preconditions
2. **트랜잭션 Firestore 실증**: 현재 2026-12-01 읽기 접근은 PASS; 트랜잭션 쓰기 IAM과 실제 데이터 보존은 미확인. 제한된 DEV 프로젝트의 별도 계정으로 샘플 문서 두 건의 create-only 실증·권한 차단 테스트 후 정리 정책 수립 필요.
3. **웹훅 전용 HTTPS Cloud Run 수신기** 필요: 기존 loopback `127.0.0.1:8787` 공유 금지. 본문 256KiB 제한은 스트림 수신 시 적용해야 하며, 타임아웃과 부하 제한, 서명키 Secret Manager, 보안 로그 최소화 필요.
4. **실패/복구**: 실패 응답만 무기한 의존하면 Tally 재시도 횟수 제한으로 유실될 수 있음. 별도 보류함, 원본 무결성 재확인, 운영자 경보, Tally API 재조회·대조 절차 필요.
5. **Tally 수신 내용과 계약 증거 분리**: 서명 이미지 URL은 이미지 바이트 원본과 다름. Tally 웹훅이 과거 화면의 계약 전문을 별도로 보내주지 않으면 제출 당시 화면의 약관을 거꾸로 확정할 수 없음. 버전 1.0/1.1 및 2026-12-07 시행일 문제 해결 전 고객 계약 승인 금지.
6. **2년 보관 의무 계산**은 단순 업로드일 기준이 아니라 실제 계약 종료일 기준의 보관·삭제 정책으로 별도 설계. 영구 Bucket Lock은 되돌릴 수 없으므로 승인 전 생성 금지.
7. **클라우드 실제 변경·비용**: 서비스 생성, IAM 역할 부여, Secret Manager 및 GCS 정책 변경, 실제 DEV 웹훅 등록, 테스트 제출은 이 코드에 포함되지 않음.

## Windows 분리 작업 폴더 — 코드 점검

```powershell
cd "$HOME\mungtheland-contract-check"
git status --short
git fetch origin feature/dev-contract-archive-design
git switch --detach origin/feature/dev-contract-archive-design
cd .\guardian-auth-server
node --test .\dev-tally-durable-receipt-plan.test.js
npm.cmd test
```

예상 전체: 기존 855개 + 신규 16개 = **871개**. 기존 노트북 DEV 서버는 그대로 유지.


## DEV Tally canonical receipt GCS 어댑터 추가 (합성 테스트 전용)

- 추가 파일: dev-tally-gcs-receipt-store.js 및 dev-tally-gcs-receipt-store.test.js. 기존 local-server.js, 실제 Tally 웹훅, 실제 Google Cloud 버킷 또는 Firestore에는 연결하지 않음.
- 팩토리 createDevTallyGcsReceiptStore({bucket,expectedBucketName,expectedProjectNumber})는 외부에서 명시적으로 주입한 DEV 전용 GCS bucket 핸들에만 createOnce와 verifyStored 메서드를 제공함. 버킷을 생성하거나 잠그거나 사용자 입력을 인증하지 않음.
- 분리된 버킷 이름: mungtheland-dev-tally-receipts-*; 원본 경로 접두사: dev/tally-canonical-receipts-v1/. 계약서 원본 경로 dev/signed-contract-v1과 분리함. object key는 form/event/submission ID를 도메인 분리 SHA-256으로 해시해 구성하고 원본 제출 ID를 경로에 직접 넣지 않음. 해시도 접근 제어를 대체하지 않음.
- 저장 대상은 파싱된 JSON을 JSON.stringify로 직렬화한 **canonical webhook event**이고, 보호자에게 표시된 계약서 전문이나 서명 이미지 원본이 아님.
- 저장 전: DEV 내부 Form ID F1Q94W, 유효 이벤트/제출 ID, FORM_RESPONSE 이벤트, canonical 본문 바이트, SHA-256, 최대 256 KiB를 상호 대조. 이 검사만으로 웹훅 HMAC 서명이 인증되지 않으므로 상위 dev-tally-durable-receipt-plan의 서명 검증을 선행할 것.
- 저장: GCS ifGenerationMatch:0 create-once, resumable:false, validation:crc32c, 캐시 비활성화. 412 중복 객체도 독립 조회로 원본 해시를 확인하기 전에는 성공으로 승인하지 않음. 기타 저장 오류는 UNKNOWN,writes:null로 보고하여 별도 읽기 복구를 요청.
- 조회: bucket 보안 정책 재확인, 객체 generation 조회, 해당 generation을 명시한 immutable read, 바이트 수 및 SHA-256 검증. 반환값에 원본 응답 내용, 서명 이미지, 보호자 이름, 비밀키를 포함하지 않음.
- 버킷 정책 검사: 이름, Google Cloud 프로젝트 번호, uniform bucket-level access, public access prevention, 잠긴 retention 정책과 **기술적 최소 30일**을 점검. 이는 보관기간의 법적 적합성 판단이 아니며 실제 2년 계약서 보존 규정이나 계약 종료일 기준 계산을 대신하지 않음. Bucket Lock은 비가역적일 수 있어 승인 없이 잠그지 말 것.
- verifyStored는 원본 바이트 무결성만 확인한다. GCS IAM 구성 전체, 실제 제출 당시 Tally 약관, 서명 진정성, 법적 동의 효력을 검증하지 않음.
- 신규 합성 테스트 16개: 메모리 GCS 버킷 50건 동시 중복 저장, 잠금/접근 정책 위반, 불확실한 업로드, 저장 내용 조작, 다른 Form ID 혼입, 원본 해시 확인, 기존 합성 replay ledger와의 통합 검증.
- 실제 DEV GCS 생성, 정책 잠금, 비밀키 설정, 웹훅 배포, 고객정보 보존, 결제·이용권 발급은 미실행.

### Windows 독립 테스트

1. cd "$HOME\mungtheland-contract-check"
2. git status --short
3. git fetch origin feature/dev-contract-archive-design
4. git switch --detach origin/feature/dev-contract-archive-design
5. cd .\guardian-auth-server
6. node --test .\dev-tally-gcs-receipt-store.test.js
7. npm.cmd test

예상: 기존 871개 + 신규 16개 = 887개. 기존 노트북 DEV 서버는 그대로 유지.
