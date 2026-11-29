# Codex work report

- Step: mvp4.7-tally-sheet-schema-compatibility
- Work time (KST): 2026-11-29T14:14:04.352+09:00
- Branch: feature/staff-attendance-desktop
- Implementation commit: 3f2072661b9f8d2488a966105937eac0a988aabf
- Implementation push: pushed
- History: history/20261129T141404352-mvp4.7-tally-sheet-schema-compatibility-3f2072661b9f.md

## Changed files

- docs/tally-admission-field-mapping.md
- docs/tally-sheets-intake-contract.md
- guardian-auth-server/tally-admission-schemas.js
- guardian-auth-server/tally-admission-schemas.test.js
- package.json

## Tests

| Command | Status | Passed | Failed | Not run |
| --- | --- | ---: | ---: | ---: |
| node --test guardian-auth-server/tally-admission-schemas.test.js | executed | 9 | 0 | 0 |
| node --test guardian-auth-server/tally-admission-sheets.test.js | executed | 25 | 0 | 0 |
| npm.cmd run check | executed | 1 | 0 | 0 |
| npm.cmd run test:ci | executed | 232 | 0 | 0 |
| node --check schema module and tests | executed | 2 | 0 | 0 |
| Read-only header comparison | executed | 1 | 0 | 0 |

- Totals: passed 270, failed 0, not run 0

## Change summary

- Compared metadata and exact header-only ranges for the source 51-column sheet and the development 53-column sheet; no response rows were read.
- Added separate LEGACY_51 and PARASITE_53 contracts with exact full-header detection and fail-closed handling for unknown schemas.
- Added a pure row normalizer and status-only diagnostic; legacy parasite data is NOT_COLLECTED_IN_SCHEMA and development free text is preserved without parsing.
- Kept the original 51-column manifest and operational adapter unchanged; no intake persistence or synchronization was enabled.

## Failure causes

- None

## Remaining risks

- The original and development headers were read only; metadata GET 2 and bounded header-range GET 5. No response rows were read and cloud writes were 0.
- Consent token meaning, Tally question identifiers, conditional rules, and signature evidence retention remain unverified.
- The parasite medication/date cell remains uninterpreted free text; its parsing contract is pending evidence.
- The new normalizer is not connected to the operational adapter; operational intake remains blocked.

## Recommended next work

- Validate the development schema against synthetic fixtures from every supported answer branch without using real submissions.
- Confirm consent and signature semantics from authorized Tally configuration evidence before enabling operational binding.
- Keep the new schema normalizer disconnected from persistence until separate approval and integration validation.
