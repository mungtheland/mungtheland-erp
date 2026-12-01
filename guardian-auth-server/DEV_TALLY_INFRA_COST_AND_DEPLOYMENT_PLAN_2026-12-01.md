> **최신 결정 — 초기 신규비용 0원 (2026-12-01)**  
> 이 문서의 월 $0~2 추정과 클라우드 구축 순서는 **장래 참고 시나리오**일 뿐, 현재 지출·배포 승인이 아닙니다. 현재 허용하는 다음 단계는 기존 GitHub/PC에서의 **로컬 읽기 전용 계약서 버전 및 증거 검증**입니다. 새로운 Cloud Run·GCS 버킷·Secret Manager·권한 변경·유료 서비스는 별도 승인 전까지 생성하거나 활성화하지 않습니다. 현재 유효한 실행 범위는 [DEV_ZERO_INITIAL_COST_CONTRACT_EVIDENCE_PLAN_2026-12-01.md](./DEV_ZERO_INITIAL_COST_CONTRACT_EVIDENCE_PLAN_2026-12-01.md)를 우선 적용합니다. 기존 무료 할당량 사용 시에도 장래 월별 비용 0원은 보증되지 않습니다.

# 멍더랜드 DEV Tally 웹훅 인프라 구축·예상 비용 검토

검토일: 2026-12-01 (Asia/Seoul)
상태: **계획서 작성만 완료 / 실제 리소스 생성·권한 변경·Tally 설정 변경 없음 / DEPLOYMENT_BLOCKED**

## 1. 현황 및 합격 기준

- 사용자 PC 946/946 PASS; Firestore 읽기 점검 PASS, 쓰기 권한 미검증.
- 최신 점검: `DEV_CLOUD_GCS_BUCKET_CONFIG_MISSING`, `firestoreReadVerified:true`, `writes:0`, `deploymentAllowed:false`. 버킷이 지정되지 않았으므로 GCS 메타데이터·IAM은 실제 검증하지 않음.
- 개발용 Tally 공유 URL `https://tally.so/r/OQGrdk` / 내부 Form ID `F1Q94W`. 운영용 Tally `https://tally.so/r/PRzER1`은 절대 변경하지 않음.
- 기존 `local-server.js`는 `127.0.0.1:8787`로 로컬 접근만 허용. 공개 HTTPS 엔드포인트로 노출 금지.
- 현재 합성 구현: HMAC webhook verifier, replay event/submission 2키 Firestore transaction, GCS canonical Tally receipt store, separate signed-contract preflight, read-only recovery audit. **실제 데이터, 제출 당시 계약 전문과 서명 이미지 원본은 연결되지 않음.**

## 2. 비용 절약형 DEV 인프라 설계 (아직 구성하지 않음)

1. Cloud Run에 완전히 분리된 DEV 전용 HTTPS 서비스 1개. 서울 `asia-northeast3`(Tier 2), request-based billing, minimum instances=0, 상한 인스턴스 1~2, HMAC 검증 통과 POST만 처리, 최소 컨테이너 크기. 기존 보호자/직원/결제 서버 코드를 컨테이너에 넣지 않음.
2. Cloud Storage에 **웹훅 canonical JSON 전용** private regional Standard bucket 1개. 보관 정책 확정 전에는 Bucket Lock을 실행하지 않음. 별도로 계약 전문/동의 문구/서명 이미지의 별도 보호 저장소 필요.
3. DEV 기본 Firestore DB에 격리된 `dev_tally_webhook_events_v1` 및 `dev_tally_webhook_submissions_v1` hash-only 기록. 서비스 계정은 꼭 필요한 Firestore 권한만 부여하고 다른 프로젝트·운영 정보를 읽지 못해야 함. Firestore IAM은 서버측 SDK와 보안 규칙의 경계가 다르므로 설계 심사 필요.
4. Secret Manager에 **Tally signing secret 1개와 독립 ledger HMAC key 1개**. 서비스 계정이 필요한 비밀 버전만 읽을 수 있게 제한하고 모든 access token/비밀값이 로그·GitHub·Google Sheets에 남지 않도록 함.
5. Artifact Registry를 컨테이너 이미지 전용으로 사용. 비용·장애 알림은 Google Cloud Billing 및 Cloud Monitoring을 활용하되 고객 정보는 로깅하지 않음.

## 3. 현행 공식 가격과 월간 추정 시나리오

확인된 공개 공식 할당량 (프로젝트가 아니라 결제 계정 기준으로 합산되는 항목도 있음):
- Cloud Run request-based: 월 2,000,000 requests, 180,000 vCPU-seconds, 360,000 GiB-seconds 상당 무료 Tier 1 기준 크레딧. 서울은 Tier 2이므로 크레딧/청구 방식 차이를 확인. 최소 인스턴스를 1 이상으로 설정하면 idle 과금 가능.
- Firestore 기본 무료 DB 1개/프로젝트: 하루 50,000 reads, 20,000 writes, 저장 공간 1 GiB. TTL, PITR, 백업 등은 별도 비용.
- Secret Manager: 결제 계정당 활성 secret versions 6개와 월 10,000 accesses 무료; 추가 활성 버전 1개 월 약 US$0.06, 추가 조회 10,000회당 US$0.03.
- Artifact Registry: 계정당 월 0.5 GiB 무료 저장.
- Cloud Storage: 저장량, API 작업, egress/지역에 따라 과금. 서울 regional Standard Storage 정확한 SKU 금액은 실제 선택 화면/요금 계산기로 최종 확인 필요.

저장 공간 규모 예시 (계산용 가정, 고객 제출량·크기 실측 아님; 24개월 동안 삭제 없는 steady state):
| 시나리오 | 신규 제출 | canonical 파일 크기 | 24개월 누적 예상 크기 |
|---|---:|---:|---:|
| 소규모 | 월 100건 | 100 KiB | 약 0.23 GiB |
| 중간 | 월 500건 | 200 KiB | 약 2.29 GiB |
| 다량 | 월 1000건 | 200 KiB | 약 4.58 GiB |

스토리지 단가를 계산용으로 **월 US$0.02~0.04/GiB**라고 가정하면, 24개월차 웹훅 canonical JSON 저장 데이터 자체는 약 월 **US$0.005~0.19** 범위다. 이 단가는 서울 리전의 확정 공식 견적이 아니라 계산 편의를 위한 예시이며, 서명 이미지/계약서, 객체 요청/검색, 네트워크, Cloud Run 기동·CPU, Cloud Build·Artifact Registry, 로그, VAT, 환율이 포함되지 않는다.

소규모 개발 실사용량에서 각 서비스 무료 할당량이 충분히 남아 있다면 **월 US$0~2 정도를 잠정 예산**으로 검토할 수 있으나 **가격 보증도 지출 상한도 아니다**. Cloud Billing 사용량과 정확한 서울 SKU 요금, 기존 계정의 무료 할당량 사용 여부, 실제 제출 크기를 확인한 뒤 재산정한다. Tally Webhooks 자체는 Tally 무료 사용자에게 제공되는 기능.

## 4. 실제 배포 전에 차단해야 할 의존성

| 순번 | 필수 항목 | 상태 |
|---:|---|---|
| 1 | 사업자 승인, 기존 결제/예산 상태와 신규 리소스 비용 확인 | 미확인 |
| 2 | 수신 서비스/서비스 계정의 DEV project 격리와 최소 IAM | 미구성 |
| 3 | 독립 Tally 서명 비밀키, 별도 ledger key 및 보안 저장 | 미구성 |
| 4 | GCS 저장/조회/버전 보존·삭제 정책, Bucket Lock의 비가역성 이해 및 명시적 승인 | 미구성 |
| 5 | 계약 종료일 기준 2년 보관과 고객 정보 삭제 요청 간 충돌 검토 | 미완료 |
| 6 | 정확한 계약서 전문과 동의 문구·서명 이미지 원본 증거 관리 | 미완료 |
| 7 | 개발용 Tally v1.0/v1.1·2026-12-07 시행일 문제 해소 | 미완료 |
| 8 | Firestore 실 서비스 계정의 create-only 트랜잭션, 안전한 복구 검증 | 미완료 |
| 9 | Tally 10초 성공응답 SLA와 재시도 5회 대비 동시 장애·중복수신 회복 | 미실증 |
| 10 | HTTPS 공개 수신점의 HMAC·본문 크기·리전·로그·모니터링 보안심사 | 미실증 |
| 11 | 비용/오류 경보 및 장애시 운영자 대응 절차 검증 | 미실증 |

이 중 하나라도 미해결이면 `DEPLOYMENT_BLOCKED` 유지. 특히 `originalSignedContractArchived:false`, `paymentEligible:false`, `passIssuable:false`는 원본 보관과 계약 성립의 실제 증거가 검증될 때까지 유지.

## 5. 배포 계획 순서 (실행하지 않음)

1. **결정 단계:** 전체 아키텍처·정확한 계약 증거·원본 보관 기간, 공개 HTTPS 노출 범위·서비스별 과금/예산을 운영자가 승인.
2. **격리 인프라 구성:** 별도 DEV 서비스 계정 및 Secret Manager, 전용 버킷(잠금 X), Firestore 수신기용 권한, 요청 기반 Cloud Run. 이 단계부터 과금 가능.
3. **최소 실증:** 합성 제출만 사용하여 HMAC→GCS 원본 저장 및 재조회→Firestore 트랜잭션→중복 재전송·충돌 차단을 실서비스로 검증.
4. **서명 원본 증거:** 역사적 Tally 제출 화면·계약서 버전·동의 문구·서명 파일을 원본으로 검증해 독립 저장소에 보관. 과거 서명을 사후 추정으로 승인하지 않음.
5. **명시적 DEV Tally 웹훅 연결:** 개발용 양식 `OQGrdk`에만 웹훅을 연결, 운영용 `PRzER1` 절대 수정 금지. 실제 HTTPS 응답 2XX를 허용하기 전에 10초 SLA, 정확한 원본 보관, replay ledger, 보류·감사 기능이 모두 동작함을 확인.
6. **배포 후 검토:** 기존 로컬 서버와 ERP·결제/발급 경계가 유지되는지 테스트. 상용 데이터·계약 승인 자동화는 별도 명시 승인.

## 공식 참고자료
- Cloud Run 요금: https://cloud.google.com/run/pricing
- Cloud Run 서울 위치/Tier 2: https://docs.cloud.google.com/run/docs/locations
- Cloud Storage 요금: https://cloud.google.com/storage/pricing
- Cloud Storage Bucket Lock(비가역): https://docs.cloud.google.com/storage/docs/bucket-lock
- Cloud Storage 조건부 생성: https://docs.cloud.google.com/storage/docs/request-preconditions
- Firestore 무료 할당량: https://firebase.google.com/docs/firestore/quotas
- Secret Manager 요금: https://cloud.google.com/secret-manager/pricing
- Artifact Registry 요금: https://cloud.google.com/artifact-registry/pricing
- Tally 무료 웹훅/10초/재시도: https://tally.so/help/webhooks
- Google Cloud Billing 예산 및 경보: https://docs.cloud.google.com/billing/docs/how-to/budgets

**주의:** 요금·무료 할당량은 바뀔 수 있고 Google Cloud Billing의 기본 예산 경보는 지출 한도가 아님. 지원되는 일부 결제 계정/서비스에 한해 지출 한도 기능이 있을 수 있으므로 현행 적용 가능 여부를 별도 확인해야 함.
