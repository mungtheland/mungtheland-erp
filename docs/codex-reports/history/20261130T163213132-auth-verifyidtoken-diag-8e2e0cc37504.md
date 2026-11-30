# Codex work report

- Step: auth-verifyidtoken-diag
- Work time (KST): 2026-11-30T16:32:13.132+09:00
- Branch: feature/staff-attendance-desktop
- Implementation commit: 8e2e0cc375047efe619f5e9818a87f4a2b85258f
- Implementation push: pushed
- History: history/20261130T163213132-auth-verifyidtoken-diag-8e2e0cc37504.md

## Changed files

- guardian-auth-server/authenticate.js
- guardian-auth-server/partner-payment-authenticate.test.js
- guardian-auth-server/partner-payment-login-flow.mjs
- guardian-auth-server/partner-payment-login-flow.test.cjs

## Tests

| Command | Status | Passed | Failed | Not run |
| --- | --- | ---: | ---: | ---: |
| node --test auth and partner login focused suite | executed | 39 | 0 | 0 |
| npm.cmd run check | executed | 1 | 0 | 0 |
| npm.cmd run test:ci | executed | 1 | 0 | 0 |
| ADC principal exact identity verification | not run | 0 | 0 | 1 |
| live Firebase token verification reproduction | not run | 0 | 0 | 1 |

- Totals: passed 41, failed 0, not run 2

## Change summary

- SERVICE_DISABLED was previously classified as a disabled API without checking its service name.
- The classifier now identifies identitytoolkit.googleapis.com explicitly and marks other or absent service names as unknown.
- Firebase Admin SDK 14.5.0 verifyIdToken with revocation checking performs an Auth account lookup through the Identity Toolkit accounts:lookup endpoint.
- Read-only Service Usage inspection reports Identity Toolkit enabled; available OAuth scopes include cloud-platform and spreadsheets.
- Server source pins the test project and uses application default credentials; exact live server principal could not be verified because account identity was unavailable without broader scope.

## Failure causes

- None

## Remaining risks

- The running local server process may have inherited credentials different from the current shell; exact process credential identity remains unverified.
- The current local OAuth identity could not be recovered through existing scopes; no additional consent was requested.
- No real token verification request was replayed, so the original user-facing failure was not reproduced.
- No Firebase, IAM, OAuth, project, or API settings were changed.

## Recommended next work

- If the error persists, inspect only the sanitized service-specific diagnostic after restarting the local development server with the intended existing ADC context.
- If permissions or scopes must change, report the exact minimum change and obtain approval before modifying configuration.
- Keep token verification and revocation checks enabled.
