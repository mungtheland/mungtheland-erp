# Codex work report

- Step: auth-verifyidtoken-diag
- Work time (KST): 2026-11-30T15:39:16.212+09:00
- Branch: feature/staff-attendance-desktop
- Implementation commit: 0c36ea57113084356aad875f24c905ca3a875bc6
- Implementation push: not-pushed
- History: history/20261130T153916212-auth-verifyidtoken-diag-0c36ea571130.md

## Changed files

- guardian-auth-server/authenticate.js
- guardian-auth-server/partner-payment-authenticate.test.js
- guardian-auth-server/partner-payment-login-flow.mjs
- guardian-auth-server/partner-payment-login-flow.test.cjs

## Tests

| Command | Status | Passed | Failed | Not run |
| --- | --- | ---: | ---: | ---: |
| node --test guardian-auth-server/authenticate.test.js guardian-auth-server/partner-payment-authenticate.test.js guardian-auth-server/partner-payment-auth-http.test.js guardian-auth-server/partner-payment-login-flow.test.cjs guardian-auth-server/partner-payment-dev-server.test.js | executed | 39 | 0 | 0 |
| npm.cmd run check | executed | 1 | 0 | 0 |
| npm.cmd run test:ci | executed | 362 | 0 | 0 |
| git diff --check | executed | 1 | 0 | 0 |

- Totals: passed 403, failed 0, not run 0

## Change summary

- Firebase Admin SDK verification errors now map to distinct safe codes for credential, permission, scope, API disabled, project, network, backend, and token claim failures.
- Installed Firebase Admin SDK 14.5.0 source confirms verifyIdToken(token, true) verifies the token and then performs an Auth account lookup for disabled and revocation state.
- This shell showed a default ADC file and no conflicting project environment setting; credential contents and identity were not read.

## Failure causes

- None

## Remaining risks

- No live token or Firebase Auth API request was made, so the actual ADC permission and backend response remain unverified.
- The original failure cause can be confirmed only by restarting the development server and repeating the user-driven check to capture its safe code.

## Recommended next work

- Restart the local development server, repeat the authentication check, and share only the diagnostic code and correlation ID.
