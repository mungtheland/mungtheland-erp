# Codex work report

- Step: mvp5.6-issue5-adc-scope
- Work time (KST): 2026-11-29T17:35:12.266+09:00
- Branch: feature/staff-attendance-desktop
- Implementation commit: d24c710a27097800d60ae3490cba9114858584e2
- Implementation push: pushed
- History: history/20261129T173512266-mvp5.6-issue5-adc-scope-d24c710a2709.md

## Changed files

- guardian-auth-server/tally-development-erp-sheets-v4-ports.js
- guardian-auth-server/tally-development-erp-sheets-v4-ports.test.js
- package-lock.json
- package.json

## Tests

| Command | Status | Passed | Failed | Not run |
| --- | --- | ---: | ---: | ---: |
| Focused ledger and v4 port tests | executed | 22 | 0 | 0 |
| npm.cmd run test:ci (318 TAP cases plus 21 script checks) | executed | 339 | 0 | 0 |
| npm.cmd run check | executed | 1 | 0 | 0 |
| node --check port module and tests | executed | 2 | 0 | 0 |
| npm.cmd ls google-auth-library | executed | 1 | 0 | 0 |
| git diff --check | executed | 1 | 0 | 0 |
| Bounded development sheet independent read checks | executed | 4 | 0 | 0 |
| Google Sheets API authorization probe via existing ADC | executed | 0 | 1 | 0 |
| powershell.exe New-CodexReport Validate | executed | 1 | 0 | 0 |
| scripts/Test-CodexReport.ps1 | executed | 24 | 0 | 0 |
| Live v4 adapter read and approved one-row write cycle | not run | 0 | 0 | 2 |

- Totals: passed 395, failed 1, not run 2

## Change summary

- Added a token provider for the v4 Sheets port using existing ADC defaults with no scope, account or project overrides.
- ADC loaded as UserRefreshClient. Google Sheets API metadata reads returned HTTP 403 PERMISSION_DENIED; the API reason was ACCESS_TOKEN_SCOPE_INSUFFICIENT.
- One bounded connector read confirmed 26 headers, one data row, the existing probe at PROCESSING revision 2 with attempt count 2 and effects zero, and no SYNTH_ISSUE5_001 row.
- Cloud results: two authenticated Sheets API GETs were denied, one bounded connector range read succeeded, and one separate adapter find had no captured result. Successful cloud writes were zero; no write request was issued.

## Failure causes

- The existing ADC authorization was rejected for insufficient Sheets scope. No scope change was made.

## Remaining risks

- The existing execution identity needs an owner-approved Sheets API scope before the API adapter can read or write this spreadsheet.
- No synthetic test row was created; the allowed save, reread, replay, conflict, transition and restart checks remain unverified.
- The live v4 adapter read did not return a captured completion result and is not counted as a pass.
- The lock is in-process only; multi-process and all production paths remain BLOCKED.

## Recommended next work

- Have the designated owner authorize the required Sheets scope through the approved credential workflow; do not reuse or expand another connector token.
- Then rerun the bounded preflight and, only if it succeeds, write SYNTH_ISSUE5_001 once while preserving row 2 and verify exact-key replay.
