# Codex work report

- Step: mvp5.6-issue4-live-adapter
- Work time (KST): 2026-11-29T17:08:57.215+09:00
- Branch: feature/staff-attendance-desktop
- Implementation commit: 2d10b5925f5540e442be1e749ade2368e6a649d9
- Implementation push: pushed
- History: history/20261129T170857215-mvp5.6-issue4-live-adapter-2d10b5925f55.md

## Changed files

- guardian-auth-server/tally-development-erp-sheets-v4-ports.js
- guardian-auth-server/tally-development-erp-sheets-v4-ports.test.js
- package.json

## Tests

| Command | Status | Passed | Failed | Not run |
| --- | --- | ---: | ---: | ---: |
| node --test guardian-auth-server/tally-development-erp-sheets-ledger.test.js guardian-auth-server/tally-development-erp-sheets-v4-ports.test.js | executed | 21 | 0 | 0 |
| Read-only adapter replay checks against captured synthetic sheet snapshot | executed | 4 | 0 | 0 |
| npm.cmd run check | executed | 1 | 0 | 0 |
| npm.cmd run test:ci (317 TAP cases plus 21 script checks) | executed | 338 | 0 | 0 |
| node --check for the new port module and test | executed | 2 | 0 | 0 |
| git diff --check | executed | 1 | 0 | 0 |
| powershell.exe scripts/New-CodexReport.ps1 Validate | executed | 1 | 0 | 0 |
| scripts/Test-CodexReport.ps1 | executed | 24 | 0 | 0 |
| Live Google Sheets append, transition and recovery cycle | not run | 0 | 0 | 1 |

- Totals: passed 392, failed 0, not run 1

## Change summary

- Added a Google Sheets v4 port restricted to the approved development spreadsheet and Sheet1 26-column ledger range; writes default to disabled and accept only synthetic rows.
- Added local API-port tests for idempotent replay, changed-content conflict, revision checks, recovery transitions, simulated response loss, and credential-safe errors.
- Read-only live inspection confirmed the existing synthetic probe row remains PROCESSING at revision 2 with attempt count 2 and all downstream effect counters at zero; adapter decisions against the captured snapshot were replay, conflict, and stale-revision rejection with zero port writes.
- Cloud access totaled five reads: one spreadsheet metadata read and four bounded A1:Z1000 value reads. Successful cloud writes were zero; the connector write tool was rejected before an API request.

## Failure causes

- None

## Remaining risks

- Live cloud writes and update recovery remain unverified because the connected Google Sheets batch-update tool was not available; the attempted connector call failed before reaching the API and the sheet was independently re-read.
- The in-process reentrant lock serializes callers in one Node process only; it is not a distributed lock and does not prove cross-process concurrency safety.
- The existing probe row remains unchanged. No new test row was appended. Sheet edit permission and actual Apps Script ScriptLock coverage remain unverified.
- Production intake, issuance, accounting and notifications remain BLOCKED.

## Recommended next work

- Enable an approved Google Sheets API write connector for the isolated development spreadsheet, then run one separately bounded synthetic-ID cycle with before/after readback while preserving the existing probe row.
- Before claiming concurrent safety, route every writer through one verified Apps Script project ScriptLock or a store with atomic unique-key semantics.
