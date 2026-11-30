# Issue #8 — 공동사업자 개별 로그인과 결제 승인자 검증

기준 브랜치 `feature/staff-attendance-desktop`, 구현은 개발 서버의 서버 측 인증 경계 및 합성 테스트에 한정한다. 실제 공동사업자 계정, 운영 데이터, Apps Script 배포는 다루지 않는다.

## 확인된 기존 구조

- Apps Script `doGet`은 직원 화면을 반환하며 로그인 인증을 수행하지 않는다. 화면의 작업자 선택은 신원 증거가 아니다.
- Apps Script의 `Session.getActiveUser().getEmail()`은 배포 방식과 도메인 조건에 따라 비어 있을 수 있다. `Session.getEffectiveUser().getEmail()`은 소유자 실행 배포에서 공유 실행 계정일 수 있으므로 개별 결제 승인자를 증명하지 않는다.
- 저장소에는 실제 Web App 배포의 실행 주체 및 접근 대상 메타데이터가 없다. 따라서 배포된 화면의 현재 로그인 식별 동작은 확인되지 않았다.
- `guardian-auth-server/authenticate.js`는 Admin SDK의 `verifyIdToken(token, true)`로 서명·폐기 상태를 확인하고 audience, issuer, subject/UID, 이메일 확인, 만료, 익명 provider를 검증한 뒤 서버 측 UID 매핑을 적용한다.
- `partner-payment-security.js`는 인증된 `co-owner` principal로 결제 증거의 `PLAN_ONLY` 객체를 만들며 외부 저장 기능이 없다. 클라이언트 `confirmed`, `confirmedBy`, role 값은 허용하지 않는다.

## 구현

`guardian-auth-server/partner-payment-authenticate.js`는 기존 Firebase Admin 검증기를 재사용하고 Google provider(`google.com`)와 Firebase 이메일·비밀번호 provider(`password`)를 허용한다. 다른 provider는 거절한다. 두 방식 모두 Admin SDK가 서명·issuer/audience·만료·폐기 여부를 검증하고, 기존 검증기가 이메일 인증 및 UID/subject 일치를 확인해야 한다. 서버 설정 `MD_PAYMENT_PARTNER_SUBJECT_IDS`는 JSON 배열 형식으로 정확히 두 개의 Firebase UID를 받아 allowlist 밖 UID를 거절한다. 실제 UID는 코드·저장소 설정에 넣지 않는다. 서버 계정 저장소는 해당 UID의 `co-owner`, 활성 상태, 검증된 이메일 매핑을 제공해야 한다. 계정 저장소의 역할과 이메일은 검증된 UID로만 조회하며 요청 본문 값은 사용하지 않는다. 반환 principal은 `{verified, status, role, subjectId}`이며 결제 정책의 승인자 식별자로만 전달된다.

개발 서버는 allowlist 두 UID만 Firebase Admin `getUser(uid)`로 조회해 계정 존재, 활성화, 이메일 인증 여부를 확인한다. 허용목록 밖 세 계정은 Auth 조회도 하지 않는다. 이 조회는 사용자가 개발 화면에서 권한 확인을 요청할 때만 실행되며, 이번 작업에서는 실행하지 않았다. 로컬 화면은 `http://localhost:<port>/partner-payment-login`으로 제공되고, 토큰 확인 API는 개발 서버의 loopback listener에서만 처리된다.

같은 모듈의 `createPartnerPaymentConfirmationPreflight`는 인증된 principal을 Issue #7 계획 함수에 연결한다. 신청 및 과거 결제 이력은 서버 읽기 포트에서 가져온다. 이 경로는 계획만 반환하고 쓰기 수는 0이다. HTTP 경로, 영속 저장소, 토큰 발급/Google OAuth 설정, 실제 계정 allowlist 설정은 추가하지 않았다.

## 계정 운영 계약과 제한

- 각 공동사업자는 별도 Google 로그인/Firebase UID를 사용해야 한다. UID와 계정 활성/역할 정보는 실제 사용자별 서버 계정 저장소에서 관리한다.
- 계정 추가는 신원 확인과 관리자 승인 뒤 서버 매핑 및 두 UID allowlist를 함께 갱신하고, 변경을 감사 기록에 남기는 절차가 필요하다.
- 권한 회수는 서버 매핑을 비활성화하고 allowlist에서 제거하며 Firebase refresh token 폐기/계정 비활성화를 수행해야 한다. 분실 계정은 즉시 동일 절차로 차단한 뒤 복구된 새 UID를 재승인한다.
- 세 계정은 테스트/일반 직원 계정으로만 매핑하고 결제 allowlist에 포함하지 않는다. 합성 테스트는 총 다섯 사용자(공동사업자 2, 비승인 사용자 3)를 구성해 세 비승인 사용자의 거절을 검증한다. 이는 실제 프로젝트 계정 목록을 조회했다는 뜻이 아니다.
- 실제 로그인 확인 절차: 개발 Firebase Web SDK에서 각 공동사업자가 자기 계정으로 이메일·비밀번호 로그인을 수행하고, UI가 ID token만 인증된 개발 API에 전달한다. 서버는 Firebase Admin `verifyIdToken(idToken, true)`와 서버 UID 매핑을 적용한다. API 응답은 principal과 계획 상태만 반환하며 토큰·이메일은 기록하지 않는다. 두 사용자 각각 승인 계획을 확인하고, 세 테스트 계정 및 변조 토큰은 거절되는지 확인한다. 비밀번호·ID token은 Codex 입력, 명령행 인자, 로그, 저장소 설정에 넣지 않는다.
- 로그인 화면과 읽기 전용 `/api/dev/partner-payment/auth-check`가 추가됐지만, 이 endpoint는 신원·allowlist 확인만 하며 결제 사전검증 API가 아니다. 실제 Firebase 계정 로그인과 서버 mapping 검증은 아직 실행하지 않아 BLOCKED다.
- 화면은 Firebase JS SDK `sendEmailVerification(user)`로 명시적인 버튼 클릭 때만 이메일을 요청하고, 돌아온 뒤 `reload(user)`로 계정 상태를 갱신한다. 이메일 인증이 확인된 경우에만 `getIdToken(true)`로 ID token을 강제 갱신해 로컬 권한 확인 endpoint에 전달한다. Firebase 공식 [사용자 관리 문서](https://firebase.google.com/docs/auth/web/manage-users)와 [User API](https://firebase.google.com/docs/reference/js/auth.user)를 기준으로 했다. 이번 작업 중 실제 인증 메일을 보내지 않았다.
- 실제 UID, 이메일, Firebase 프로젝트 내 공동사업자 계정 상태는 현재 설정에서 확인하지 않았고 코드·보고서에 넣지 않았다.
- 두 공동사업자의 전역 ERP 관리자 역할은 이번 모듈에서 구현하지 않는다. 모듈은 결제 확인 권한만 판정한다.
- 상품 카탈로그, 결제 증빙의 영속 원장, 이용권 발급과 출석 차감은 기존대로 별도 BLOCKED 경계다.

## 검증 상태

합성 테스트는 두 allowlisted Google/password-provider UID, 위조/폐기/만료/잘못된 project·issuer·subject·이메일, 다른 세 사용자, 비공동사업자, 비활성 계정, 잘못된 역할, 클라이언트 actor 위조, 서버 신청/이력 포트 장애를 검증한다. 모든 성공 결과는 `PLAN_ONLY` 및 `writes: 0`이며 실패는 `BLOCKED`다.

실제 Google 로그인, Firebase provider 설정, 개별 계정 프로비저닝, 앱 배포 설정은 외부에서 확인하지 않았다. 그러므로 실제 결제 승인자 인증과 운영 사용 준비는 BLOCKED다.
