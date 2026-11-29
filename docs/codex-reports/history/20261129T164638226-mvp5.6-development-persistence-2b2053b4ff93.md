# Codex work report

- Step: mvp5.6-development-persistence
- Work time (KST): 2026-11-29T16:46:38.226+09:00
- Branch: feature/staff-attendance-desktop
- Implementation commit: 2b2053b4ff9374dbb9f9580d7f08dc76cd9aab9f
- Implementation push: pushed
- History: history/20261129T164638226-mvp5.6-development-persistence-2b2053b4ff93.md

## Changed files

- docs/mvp-implementation-plan.md
- docs/mvp56-development-erp-persistence.md
- guardian-auth-server/tally-development-erp-sheets-ledger.js
- guardian-auth-server/tally-development-erp-sheets-ledger.test.js
- package.json

## Tests

| Command | Status | Passed | Failed | Not run |
| --- | --- | ---: | ---: | ---: |
| node --test tally-development-erp-sheets-ledger.test.js tally-development-erp-integration.test.js tally-intake-readiness.test.js tally-admission-schemas.test.js tally-admission-sheets.test.js | executed | 84 | 0 | 0 |
| npm.cmd run check | executed | 1 | 0 | 0 |
| npm.cmd run test:ci (includes 289 prior checks and 14 ledger cases) | executed | 303 | 0 | 0 |
| node --check ledger module and test | executed | 2 | 0 | 0 |
| git diff --check | executed | 1 | 0 | 0 |
| Live isolated ERP sheet initialization and persistence cycle | not run | 0 | 0 | 1 |

- Totals: passed 391, failed 0, not run 1

## Change summary

- Added a development-sheet-only 26-column ledger adapter contract with exact target allowlist, exact submission-ID idempotency, lock requirement, revision checks and readback after uncertain writes.
- Validated crash/retry and duplicate scenarios with synthetic adapters; zero issuance, accounting, notification, external, or source-row effects are exposed.
- Read-only cloud inspection used five Google Sheets reads and one Drive metadata read; no cloud writes occurred because the connected account edit permission was not verifiable.

## Failure causes

- None

## Remaining risks

- Google Drive metadata did not expose a verifiable edit capability or editor role for the connected account; Issue #3 requires stopping when write permission is unclear.
- Google Sheets itself has no unique constraint, transaction, or distributed lock. Mock lock tests do not prove cross-process deduplication; a common Apps Script ScriptLock also covers only callers using the same script project.
- Actual persistent restart, live partial write, live response-loss, and live concurrent request tests remain unverified. No Tally response payload was read or stored.

## Recommended next work

- Have the designated development sheet owner verify editor access for the approved execution identity; recheck the sheet remains empty before any separately approved persistence run.
- Before any real integration pass, ensure all writers share one verified ScriptLock project or select a store with atomic unique-key semantics; keep issuance, accounting, notifications and production blocked.
