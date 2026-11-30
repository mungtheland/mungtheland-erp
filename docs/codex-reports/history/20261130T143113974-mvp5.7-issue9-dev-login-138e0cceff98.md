# Codex work report

- Step: mvp5.7-issue9-dev-login
- Work time (KST): 2026-11-30T14:31:13.974+09:00
- Branch: feature/staff-attendance-desktop
- Implementation commit: 138e0cceff98539b5e0c12c8ca0cbe4553e5c373
- Implementation push: pushed
- History: history/20261130T143113974-mvp5.7-issue9-dev-login-138e0cceff98.md

## Changed files

- docs/issue-8-partner-payment-auth.md
- guardian-auth-server/local-server.js
- guardian-auth-server/partner-payment-auth-http.js
- guardian-auth-server/partner-payment-auth-http.test.js
- guardian-auth-server/partner-payment-authenticate.js
- guardian-auth-server/partner-payment-authenticate.test.js
- guardian-auth-server/partner-payment-dev-login.html
- guardian-auth-server/partner-payment-login-flow.mjs
- guardian-auth-server/partner-payment-login-flow.test.cjs
- package.json

## Tests

| Command | Status | Passed | Failed | Not run |
| --- | --- | ---: | ---: | ---: |
| node --test guardian-auth-server/partner-payment-authenticate.test.js guardian-auth-server/partner-payment-auth-http.test.js guardian-auth-server/partner-payment-login-flow.test.cjs guardian-auth-server/partner-payment-security.test.js | executed | 27 | 0 | 0 |
| npm.cmd run test:ci | executed | 349 | 0 | 0 |
| npm.cmd run check | executed | 1 | 0 | 0 |
| node --check modified server and auth modules | executed | 5 | 0 | 0 |
| git diff --check | executed | 1 | 0 | 0 |
| No Firebase Auth API, email, payment, or deployment calls | executed | 1 | 0 | 0 |
| scripts/New-CodexReport.ps1 -Mode Validate | executed | 1 | 0 | 0 |
| scripts/Test-CodexReport.ps1 | executed | 24 | 0 | 0 |

- Totals: passed 409, failed 0, not run 0

## Change summary

- Added a loopback development login page for Firebase email/password sign-in with an explicit sendEmailVerification button; no email is sent automatically.
- After the user follows the email link, the page reloads Firebase user state, checks emailVerified, forces getIdToken(true), and calls a read-only local auth-check endpoint.
- Reused Issue 8 Firebase Admin verification and exact two-subject server allowlist; the Firebase Admin account adapter queries only allowlisted users and requires active, email-verified accounts. Three non-partner accounts are denied in synthetic tests.
- Added loopback origin checks, no-store responses, a generic auth result without account identifiers, environment mapping documentation, and CI coverage.

## Failure causes

- None

## Remaining risks

- Actual co-owner login, Firebase email/password provider state, email template delivery, and identity mapping were not tested; no verification emails were sent.
- MD_PAYMENT_PARTNER_SUBJECT_IDS is not configured in this workspace, so the auth-check endpoint remains fail-closed with configuration unavailable until an operator supplies exactly two approved subject IDs and the development server restarts.
- The endpoint verifies identity and authorization only. It does not confirm or persist payment; durable evidence, production deployment, real payment, pass issuance, and attendance deduction remain BLOCKED.
- No Firebase Auth, cloud data, or deployment operations were performed.

## Recommended next work

- In a separately approved development session, configure the two approved subject IDs in the server environment without committing the value, restart the loopback server, and let each co-owner perform a supervised login and email verification.
- Keep payment preflight and durable evidence storage disabled until their server-side data contracts and separate approval are complete.
