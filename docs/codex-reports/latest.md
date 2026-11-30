# Codex work report

- Step: mvp5.7-issue8-password-auth
- Work time (KST): 2026-11-30T14:10:00.416+09:00
- Branch: feature/staff-attendance-desktop
- Implementation commit: f69b2fec22a4287b6f592ccbec06083a9eb28a77
- Implementation push: pushed
- History: history/20261130T141000416-mvp5.7-issue8-password-auth-f69b2fec22a4.md

## Changed files

- docs/issue-8-partner-payment-auth.md
- guardian-auth-server/partner-payment-authenticate.js
- guardian-auth-server/partner-payment-authenticate.test.js

## Tests

| Command | Status | Passed | Failed | Not run |
| --- | --- | ---: | ---: | ---: |
| node --test guardian-auth-server/partner-payment-authenticate.test.js guardian-auth-server/partner-payment-security.test.js | executed | 20 | 0 | 0 |
| npm.cmd run test:ci | executed | 342 | 0 | 0 |
| npm.cmd run check | executed | 1 | 0 | 0 |
| git diff --check | executed | 1 | 0 | 0 |
| No Firebase Auth API, payment, issuance, or deployment calls | executed | 1 | 0 | 0 |
| scripts/New-CodexReport.ps1 -Mode Validate | executed | 1 | 0 | 0 |
| scripts/Test-CodexReport.ps1 | executed | 24 | 0 | 0 |

- Totals: passed 390, failed 0, not run 0

## Change summary

- Extended the server-verified partner authenticator to accept Firebase password and Google providers while retaining revoked-token, verified-email, project, issuer, audience, expiry, and subject checks.
- Added a server-environment parser for exactly two distinct partner subject IDs; actual IDs remain outside source and reports.
- Added synthetic five-account coverage: two allowlisted co-owners can produce a no-write payment plan and three other accounts are denied; documented account mapping and manual login verification steps.

## Failure causes

- None

## Remaining risks

- The stated five-account population was not independently queried; local tests use synthetic identities only.
- Actual partner subject IDs, active co-owner mappings, email-verification status, and Firebase password-provider configuration were not verified; real login remains BLOCKED.
- No payment HTTP route or durable evidence store is wired. Payment confirmation remains PLAN_ONLY; production deployment, payment writes, pass issuance, and attendance deduction remain BLOCKED.
- No cloud reads or writes and no deployment occurred.

## Recommended next work

- In an approved development session, verify the two individual accounts are email-verified and password sign-in is enabled, then register only their subject IDs in the server environment and active co-owner mapping store without logging identity data.
- After the authenticated development route and durable evidence read/write contract are separately approved, run a supervised login-only verification before considering any payment confirmation test.
