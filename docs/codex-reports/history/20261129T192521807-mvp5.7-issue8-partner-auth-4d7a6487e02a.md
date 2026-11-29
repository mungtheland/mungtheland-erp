# Codex work report

- Step: mvp5.7-issue8-partner-auth
- Work time (KST): 2026-11-29T19:25:21.807+09:00
- Branch: feature/staff-attendance-desktop
- Implementation commit: 4d7a6487e02ae7076a69b2cb074a1b3221b918e4
- Implementation push: pushed
- History: history/20261129T192521807-mvp5.7-issue8-partner-auth-4d7a6487e02a.md

## Changed files

- docs/issue-8-partner-payment-auth.md
- guardian-auth-server/partner-payment-authenticate.js
- guardian-auth-server/partner-payment-authenticate.test.js
- package.json

## Tests

| Command | Status | Passed | Failed | Not run |
| --- | --- | ---: | ---: | ---: |
| node --test guardian-auth-server/partner-payment-authenticate.test.js guardian-auth-server/partner-payment-security.test.js | executed | 17 | 0 | 0 |
| npm.cmd run test:ci | executed | 339 | 0 | 0 |
| npm.cmd run check | executed | 1 | 0 | 0 |
| git diff --check | executed | 1 | 0 | 0 |
| No cloud API, Apps Script, or payment calls | executed | 1 | 0 | 0 |
| scripts/New-CodexReport.ps1 -Mode Validate | executed | 1 | 0 | 0 |
| scripts/Test-CodexReport.ps1 | executed | 24 | 0 | 0 |

- Totals: passed 384, failed 0, not run 0

## Change summary

- Added a development-only Firebase Admin authenticator that requires Google sign-in and exactly two server-allowlisted co-owner subject IDs.
- Connected verified principals to the Issue 7 payment confirmation PLAN_ONLY policy through server-owned application and evidence read ports; all plans report zero writes.
- Documented Apps Script identity limits, account administration requirements, and remaining production blockers.
- A first full-suite run exposed a UTF-8 BOM introduced during a local package edit; the BOM was removed and the complete CI suite then passed.

## Failure causes

- None

## Remaining risks

- Actual co-owner subject IDs, Firebase account mappings, and Google provider configuration were not inspected; live authentication remains BLOCKED.
- The deployed Apps Script execution identity and access audience are not recorded in the repository; its caller identity cannot be relied on for payment authorization.
- No HTTP endpoint or durable payment evidence store was added. Product approval, payment persistence, pass issuance, and attendance deduction remain BLOCKED.
- No cloud reads or writes, real-user authentication, Apps Script execution, or deployment occurred.

## Recommended next work

- Provision and review exactly two individual Google/Firebase identities in a separately approved development environment, then verify server-side subject mappings without exposing identity data.
- Before any payment write, separately approve an isolated durable evidence store and server-side admission/catalog read ports; keep production deployment disabled.
