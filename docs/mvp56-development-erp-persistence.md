# MVP 5.6 개발 ERP 영속성 검증

## 범위와 실제 자원 확인

Issue #3에서 지정한 독립 개발 ERP 스프레드시트만을 쓰기 대상 후보로 확인했다. 파일 ID·제목, `Sheet1`, 26열 구성이 일치했다. `A1:Z1000` 값 조회는 비어 있었고, 대상 범위의 셀 메타데이터에서도 기존 값이나 데이터 검증 규칙이 확인되지 않았다. Drive 메타데이터의 부모는 지정 개발 폴더와 일치했다.

같은 Issue가 허용한 개발 Tally 응답 원본은 메타데이터만 확인한 뒤 `시트1!A3:A13`의 제출 ID 열만 읽었다. 11행 모두 ID가 있고 중복은 없었다. 다른 열, 응답 내용, 이름·연락처·건강정보·서명 참조는 읽지 않았다.

실제 쓰기는 하지 않았다. Google Drive metadata 응답은 연결 계정의 `canEdit`/편집 role을 확인 가능한 형태로 제공하지 않았고 `source_visibility_status`도 `access_not_verified`였다. Issue #3의 “쓰기 권한이 불명확하면 중단” 규칙에 따라 접근 권한을 시험 쓰기로 추정하지 않고 클라우드 저장 실증을 중단했다.

## 로컬 어댑터

`guardian-auth-server/tally-development-erp-sheets-ledger.js`는 개발 시트 ID와 `Sheet1`만 허용하며, 26열 헤더를 정확히 검증한다. 별도의 읽기·헤더 초기화·append·row update 포트와 공유 직렬화 lock 포트를 주입받는다. 실제 Google API 클라이언트나 자격증명은 포함하지 않는다.

계약은 정확한 `TALLY_DEV:<submissionId>` 키를 사용한다. 동일 키/동일 fingerprint는 재생으로 처리하고 내용 충돌·중복 기존 키·revision 충돌은 차단한다. 쓰기 응답이 불명확하면 독립 재조회 후 결과를 분류하고 자동 append/update를 재실행하지 않는다. 행에는 ID-only 테스트 표식과 0인 이용권 발급·회계·알림 effect count만 두며 원본 payload는 저장하지 않는다.

합성 테스트는 초기화 fail-closed, 정확 헤더, ID 누락·중복·충돌, adapter 재생성 후 영속 재조회, 공유 mock lock을 통한 동시 호출, 응답 유실, pre-write 실패, 부분 상태, revision 충돌, schema drift를 검증한다. 이는 모의 포트 테스트이며 Google Sheets 동작 검증은 아니다.

## 원자성 및 동시성 제한

Sheets 자체에는 고유키 제약, compare-and-set, 다중 행/시트 트랜잭션 또는 분산 락이 없다. 테스트의 shared lock은 같은 프로세스에 주입한 mock뿐이다. 실제 Apps Script `ScriptLock`을 사용하더라도 같은 script project를 통한 실행만 직렬화할 수 있고 외부 프로젝트·직접 Sheets API 작성자까지 잠그지 못한다. append 성공 뒤 응답 유실, 행 상태 update 중단, 동시 조회 후 append 사이의 경쟁 창이 남는다. 그러므로 실제 다중 프로세스 중복 방지나 원자적 업무 커밋은 PASS가 아니다.

## 검증 결과

- 로컬 ledger 집중 테스트: PASS.
- 전체 CI와 기존 MVP 5.5 회귀: PASS.
- 실제 개발 Tally 제출: 0.
- 클라우드 읽기: Google Sheets 5회(원본 및 대상 metadata, 제출 ID 열, 대상 empty range/cell metadata), Drive 파일 metadata 1회. 총 6회.
- 개발 ERP Sheet 쓰기: 0. 연결 계정 편집 권한 미확인으로 중단.
- 운영 Sheets/Tally/ERP/Drive 접근·변경: 0.
- 실제 발급·회계·알림 및 서명 URL 요청: 0.

## 다음 진입 조건

소유자가 현재 연결 계정의 편집 권한을 독립적으로 확인하거나 승인된 편집 주체를 제공해야 한다. 그 뒤에는 빈 시트와 exact header를 재확인하고 승인된 개발 시트에만 synthetic ID-only marker를 기록해 재조회·재시작·응답 유실을 시험할 수 있다. 단일 Sheets만으로 실제 다중 프로세스 원자성은 입증할 수 없으므로 단일 Apps Script project의 공통 `ScriptLock` 경계와 모든 writer 경로를 먼저 통제하고 별도 장애 주입 검증이 필요하다. 운영 연결·배포·발급·회계 반영은 별도 승인이 있기 전까지 BLOCKED다.
