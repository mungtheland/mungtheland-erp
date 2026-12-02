# Codex work report

- Step: minimum-opening
- Work time (KST): 2026-12-02T16:41:07.373+09:00
- Branch: codex/launch-readiness-2026-12-07
- Implementation commit: 2a16c210141419067ea6ebdb0d77831c615ba4e1
- Implementation push: pushed
- History: history/20261202T164107373-minimum-opening-2a16c2101414.md

## Changed files

- docs/minimum-opening-2026-12-07.md
- guardian-auth-server/manual-opening-diary.js
- guardian-auth-server/manual-opening-ledger.js
- guardian-auth-server/manual-opening-review.js
- guardian-auth-server/manual-opening-review.test.js
- package.json

## Tests

| Command | Status | Passed | Failed | Not run |
| --- | --- | ---: | ---: | ---: |
| npm run check | executed | 1 | 0 | 0 |
| npm run test:ci 전체 명령 | executed | 1 | 0 | 0 |
| 가디언 서버 npm test | executed | 1334 | 0 | 0 |
| 실제 운영 계정 및 데이터 연동 | not run | 0 | 0 | 1 |
| Windows ACL 및 실제 백업 복원 | not run | 0 | 0 | 1 |

- Totals: passed 1336, failed 0, not run 2

## Change summary

- 공동사업자의 계약 사본 확인과 독립 결제 승인 기록을 제한된 SQLite 원장에 저장한다.
- 알림장은 하원 후 직원이 공개하며 해당 보호자만 열람할 수 있다.
- 기존 발급과 차감 차단을 유지했고 여덟 기능의 판정과 통합 체크리스트를 기록했다.
- 루트 회귀 테스트는 TAP 사례 489건과 별도 검증 명령을 성공적으로 실행했다.

## Failure causes

- None

## Remaining risks

- 신규 기능의 운영 화면 및 실제 인증 포트는 연결하지 않았다.
- 이용권 발급과 차감은 승인된 단일 운영 원장 연결 전까지 보류한다.

## Recommended next work

- 개별 권한과 비공개 원장 및 보호자 열람을 승인된 격리 환경에서 검증한다.
- 기존 승인 정책을 재사용하고 최소 운영 체크리스트에 따라 현장 담당자와 원장을 확인한다.
