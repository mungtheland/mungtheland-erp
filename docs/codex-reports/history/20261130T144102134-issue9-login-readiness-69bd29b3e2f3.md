# Codex work report

- Step: issue9-login-readiness
- Work time (KST): 2026-11-30T14:41:02.134+09:00
- Branch: feature/staff-attendance-desktop
- Implementation commit: 69bd29b3e2f32b1cdcd11127dd4aa7c04f631713
- Implementation push: pushed
- History: history/20261130T144102134-issue9-login-readiness-69bd29b3e2f3.md

## Changed files

- docs/issue-9-login-readiness.md
- guardian-auth-server/partner-payment-dev-server.js
- guardian-auth-server/partner-payment-dev-server.test.js
- package.json
- scripts/start-partner-payment-dev-login.ps1

## Tests

| Command | Status | Passed | Failed | Not run |
| --- | --- | ---: | ---: | ---: |
| node --test login readiness unit tests | executed | 20 | 0 | 0 |
| npm.cmd run test:ci | executed | 351 | 0 | 0 |
| npm.cmd run check | executed | 1 | 0 | 0 |
| node syntax check | executed | 1 | 0 | 0 |
| PowerShell launcher parser validation | executed | 1 | 0 | 0 |
| git diff --check | executed | 1 | 0 | 0 |
| No Firebase API, email, login, or cloud write calls | executed | 1 | 0 | 0 |
| Actual partner login and verification email | not run | 0 | 0 | 1 |
| scripts/New-CodexReport.ps1 -Mode Validate | executed | 1 | 0 | 0 |
| scripts/Test-CodexReport.ps1 | executed | 24 | 0 | 0 |

- Totals: passed 401, failed 0, not run 1

## Change summary

- Added the isolated loopback login server for the Firebase test project.
- Added a masked local launcher that temporarily passes two subject IDs in process environment and restores previous values when stopped.
- Firebase Admin SDK initialization and configuration validation completed locally without token issuance or API calls.

## Failure causes

- None

## Remaining risks

- No partner subject allowlist is set; server is prepared but not running until the user enters both IDs locally.
- ADC provider initialization was checked without issuing a token or calling Firebase APIs. Actual credentials, account existence, active state, and email verification are not verified.
- The claimed five-account population and partner mappings were not independently queried. No login or email was performed.
- Payment persistence, issuance, deduction, and deployment remain disabled.

## Recommended next work

- Run scripts/start-partner-payment-dev-login.ps1 from the repository root, enter both IDs at the masked prompts, and use the printed localhost login URL. Stop with Ctrl+C.
- Each co-owner should manually sign in, request a verification email, follow its link, refresh the account state and token, and confirm authorization; verify a non-partner account is denied. Do not store or share credentials.
