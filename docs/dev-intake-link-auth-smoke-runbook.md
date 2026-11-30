# 멍더랜드 DEV 입소 연결 API — 실행 검증 절차

대상: `feature/staff-attendance-desktop`, `guardian-auth-server`. **운영용이 아님**.

## 사전 조건
- Node.js 22, 의존성 설치 완료
- Firebase 테스트 프로젝트 `mungtheland-guardian-test`의 Google Application Default Credentials
- Firebase Admin 권한 및 기존 공동사업자 인증 환경 설정
- `MD_PAYMENT_PARTNER_SUBJECT_IDS`: Firebase UID 2개 JSON 배열
- 공동사업자 본인의 **테스트 Firebase ID 토큰** (서버에 저장하거나 채팅에 붙여넣지 않음)
- 파일 저장 디렉터리: 서버 로컬 절대경로, Unix 권한 0700, 운영 자료와 분리
- 서버는 127.0.0.1에서만 리슨

## 1. 기존 단위/통합 테스트
```bash
cd guardian-auth-server
npm ci
node --test tally-payment-intake-link-token.test.js tally-payment-intake-token-crypto.test.js tally-payment-intake-unique-store.test.js tally-payment-intake-link-runtime.test.js tally-payment-intake-link-http.test.js tally-payment-intake-link-node-route.test.js
```

## 2. 개발 서버
```bash
mkdir -p /tmp/mungtheland-dev-link-store
chmod 700 /tmp/mungtheland-dev-link-store
export GOOGLE_CLOUD_PROJECT=mungtheland-guardian-test
export MD_DEV_INTAKE_LINK_ENABLED=enabled
export MD_DEV_INTAKE_LINK_DIRECTORY=/tmp/mungtheland-dev-link-store
# 기존 guardian 테스트 UID/이메일, 공동사업자 UID 환경변수 및 ADC 별도 설정 필요
node local-server.js
```

## 3. Firebase ID 토큰을 사용한 실증
새 터미널에서 토큰을 안전한 방식으로 환경변수 `MD_DEV_FIREBASE_ID_TOKEN`에 설정한 다음:
```bash
node guardian-auth-server/dev-intake-link-smoke.js
```
성공 시 `PASS: issue, inspect, duplicate blocked, invalid auth blocked, payment disabled` 출력.

**주의:** Firebase ID 토큰은 비밀정보이므로 명령행 인수, URL, 로그, GitHub 커밋에 넣지 않는다. 토큰 발급/검증은 운영 고객 데이터나 실제 결제·이용권 발급을 변경하지 않는다. 인증 실패 시 우회하지 말고 서버 설정 및 Firebase 계정 매핑을 확인한다.

## 4. 승인 기준
- Node 테스트 통과
- 실 Firebase 공동사업자 ID 토큰으로 smoke PASS
- 승인되지 않은 UID의 접근 차단 확인
- 개발용 Tally에 검증된 연결 ID 필드 도입 후 교차 양식 검증
- 그 전까지 결제 승인/이용권 발급 차단 유지

## 제한
파일 기반 저장은 단일 서버 개발용이며 다중 인스턴스/공유 파일시스템/운영 환경에 부적합하다. 부분 기록이 남으면 자동 삭제하지 않고 수동 복구한다. 기존 서버는 로컬 전용이며 외부에서 접근 가능한 API로 배포하지 않는다.
