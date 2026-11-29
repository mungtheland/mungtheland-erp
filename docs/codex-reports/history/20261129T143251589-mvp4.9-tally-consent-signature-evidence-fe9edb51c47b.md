# Codex work report

- Step: mvp4.9-tally-consent-signature-evidence
- Work time (KST): 2026-11-29T14:32:51.589+09:00
- Branch: feature/staff-attendance-desktop
- Implementation commit: fe9edb51c47bc9aecb9fd3601f4f2958e44359d4
- Implementation push: pushed
- History: history/20261129T143251589-mvp4.9-tally-consent-signature-evidence-fe9edb51c47b.md

## Changed files

- docs/tally-admission-field-mapping.md
- docs/tally-sheets-intake-contract.md
- guardian-auth-server/tally-admission-schemas.js
- guardian-auth-server/tally-admission-schemas.test.js

## Tests

| Command | Status | Passed | Failed | Not run |
| --- | --- | ---: | ---: | ---: |
| node --test guardian-auth-server/tally-admission-schemas.test.js | executed | 21 | 0 | 0 |
| node --test guardian-auth-server/tally-admission-sheets.test.js | executed | 25 | 0 | 0 |
| npm.cmd run check | executed | 1 | 0 | 0 |
| npm.cmd run test:ci | executed | 244 | 0 | 0 |
| node --check schema module and tests | executed | 2 | 0 | 0 |
| git diff --check | executed | 1 | 0 | 0 |
| Read-only development response classification | executed | 1 | 0 | 0 |

- Totals: passed 295, failed 0, not run 0

## Change summary

- Read only development spreadsheet metadata and the exact 53-column header plus one approved test response; no raw values were logged or persisted.
- All five independent consent response cells were present strings of length four; token meaning remains MEANING_UNVERIFIED and no accepted decision was made.
- The photo/video response matched the decline option for this single sample; it has no admission approval impact.
- The signature reference was a 319-character HTTPS URL shape with a token/signature-like query parameter name and no expiry-like parameter name observed; URL was never accessed or downloaded.
- Conditional answer values were summarized by presence only; Sheets does not expose whether each conditional question was shown.

## Failure causes

- None

## Remaining risks

- Cloud reads were metadata GET 1 and bounded A1:BA2 GET 3; cloud writes 0. The same single response row was rechecked to ensure the sanitized URL-format summary was accurate.
- Consent meanings remain unverified beyond this single response; no consent token strings were retained or reported.
- Photo/video decline was observed in one development response only; this does not prove all response token variants or editor configuration.
- The signature URL was not accessed. Its availability, expiry behavior, source-file retention, legal validity, and long-term preservation remain unverified.
- Ten conditional detail fields were empty and one parasite detail was present; Sheets does not record visibility, so no conditional display state was verified.
- Operational intake, storage, synchronization, and Tally configuration remain unchanged and blocked.

## Recommended next work

- Verify every consent and conditional branch using authorized synthetic submissions or a permitted Tally configuration export.
- Define and verify signature evidence retention without logging or exposing link contents.
- Keep operational intake disabled until all token, field-ID, condition, and evidence gates are resolved.
