# Codex work report

- Step: issue10-auth-diagnostics
- Work time (KST): 2026-11-30T15:03:24.199+09:00
- Branch: feature/staff-attendance-desktop
- Implementation commit: 497ce0e79db4f66a02b071fa03ee1425cb2d9e78
- Implementation push: pushed
- History: history/20261130T150324199-issue10-auth-diagnostics-497ce0e79db4.md

## Changed files

- guardian-auth-server/authenticate.js
- guardian-auth-server/partner-payment-auth-http.js
- guardian-auth-server/partner-payment-auth-http.test.js
- guardian-auth-server/partner-payment-authenticate.js
- guardian-auth-server/partner-payment-authenticate.test.js
- guardian-auth-server/partner-payment-dev-login.html
- guardian-auth-server/partner-payment-dev-server.js
- guardian-auth-server/partner-payment-login-flow.mjs
- guardian-auth-server/partner-payment-login-flow.test.cjs

## Tests

| Command | Status | Passed | Failed | Not run |
| --- | --- | ---: | ---: | ---: |
| node --test guardian-auth-server/authenticate.test.js guardian-auth-server/partner-payment-authenticate.test.js guardian-auth-server/partner-payment-auth-http.test.js guardian-auth-server/partner-payment-login-flow.test.cjs guardian-auth-server/partner-payment-dev-server.test.js | executed | 37 | 0 | 0 |
| npm.cmd run check | executed | 1 | 0 | 0 |
| npm.cmd run test:ci | executed | 360 | 0 | 0 |
| git diff --check | executed | 1 | 0 | 0 |

- Totals: passed 399, failed 0, not run 0

## Change summary

- Firebase verification, claim, account lookup, and allowlist failures now map to fixed diagnostic codes.
- Detailed codes and correlation IDs are exposed only to loopback development auth-check requests.
- Email verification, revoked-token checks, the two-subject allowlist, and no-write behavior remain enforced.

## Failure causes

- None

## Remaining risks

- The original live failure cause is not confirmed until the user repeats the check after restarting the development server.
- No real login, email send, Firebase call, cloud data write, or deployment was performed.

## Recommended next work

- Restart the loopback development server and repeat the user-driven check once, then share only the safe diagnostic code and correlation ID.
