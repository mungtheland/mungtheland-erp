# Codex work report

- Step: mvp5.6-issue5-sheets-live-verify
- Work time (KST): 2026-11-29T18:12:38.522+09:00
- Branch: feature/staff-attendance-desktop
- Implementation commit: d24c710a27097800d60ae3490cba9114858584e2
- Implementation push: pushed
- History: history/20261129T181238522-mvp5.6-issue5-sheets-live-verify-d24c710a2709.md

## Changed files

- guardian-auth-server/tally-development-erp-sheets-v4-ports.js
- guardian-auth-server/tally-development-erp-sheets-v4-ports.test.js
- package-lock.json
- package.json

## Tests

| Command | Status | Passed | Failed | Not run |
| --- | --- | ---: | ---: | ---: |
| ADC Sheets API authorization and bounded read | executed | 1 | 0 | 0 |
| Initial conservative pre-write guard blocks before any write | executed | 1 | 0 | 0 |
| One approved synthetic append and independent persistence readback | executed | 1 | 0 | 0 |
| Same-ID replay and duplicate prevention | executed | 1 | 0 | 0 |
| Changed-content conflict | executed | 1 | 0 | 0 |
| Revision conflict in write-disabled verification | executed | 1 | 0 | 0 |
| Existing probe preservation and single new row | executed | 1 | 0 | 0 |
| node --test ledger and v4 port tests | executed | 22 | 0 | 0 |
| npm.cmd run test:ci | executed | 318 | 0 | 0 |
| npm.cmd run check | executed | 1 | 0 | 0 |
| git diff --check | executed | 1 | 0 | 0 |
| New-CodexReport Validate | executed | 1 | 0 | 0 |
| Test-CodexReport.ps1 | executed | 24 | 0 | 0 |

- Totals: passed 374, failed 0, not run 0

## Change summary

- Reused the existing ADC token provider and v4 Sheets port against the allowlisted development spreadsheet and Sheet1 only.
- ADC-backed Sheets GET succeeded; the bounded snapshot had 26 matching headers and the existing synthetic row only before the new record.
- One append persisted SYNTH_ISSUE5_001 as a synthetic PENDING row; independent reads confirmed row count two and the expected state, revision and zero downstream effects.
- The prior SYNTH_MVP56_PROBE_001 row was not in the append range; its state, revision, attempt count and effect counters remained unchanged.
- Same-ID replay, duplicate prevention, changed-content conflict and revision conflict were verified in write-disabled mode after persistence.
- Google Sheets API calls: 18 GET reads and exactly 1 successful append POST; no PUT, delete or other write request.

## Failure causes

- None

## Remaining risks

- The live writer process did not provide a captured final console summary; the single persisted row was confirmed independently and the write was not retried.
- The historical probe boolean was returned in a formatted string representation; the initial fail-closed guard blocked before writing, then the preflight was repeated with representation-safe comparison.
- This validated only the isolated development sheet. Production Tally, ERP intake, pass issuance, accounting, notifications and deployment remain BLOCKED.
- The lock is process-local and does not establish cross-process concurrency safety.

## Recommended next work

- Keep the Issue 5 synthetic row as test evidence and preserve the existing probe row.
- Use a separately approved task for any production integration; do not enable downstream effects from this verification.
