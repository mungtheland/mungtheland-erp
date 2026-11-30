# Codex work report

- Step: firebase-admin-impersonation
- Work time (KST): 2026-11-30T17:25:33.055+09:00
- Branch: feature/staff-attendance-desktop
- Implementation commit: 6faed1e5a3caf7ebbcde28d587e0ef38e456327e
- Implementation push: not-pushed
- History: history/20261130T172533055-firebase-admin-impersonation-6faed1e5a3ca.md

## Changed files

- guardian-auth-server/firebase-admin-impersonated-credential.js
- guardian-auth-server/firebase-admin-impersonated-credential.test.js
- guardian-auth-server/local-server.js
- guardian-auth-server/package-lock.json
- guardian-auth-server/package.json
- guardian-auth-server/partner-payment-dev-server.js
- guardian-auth-server/partner-payment-dev-server.test.js
- package.json

## Tests

| Command | Status | Passed | Failed | Not run |
| --- | --- | ---: | ---: | ---: |
| node --test Firebase Admin and partner login focused suite | executed | 35 | 0 | 0 |
| npm.cmd run check | executed | 1 | 0 | 0 |
| npm.cmd run test:ci | executed | 1 | 0 | 0 |
| Existing ADC runtime impersonation token probe | executed | 1 | 0 | 0 |

- Totals: passed 38, failed 0, not run 0

## Change summary

- Firebase Admin development credentials now impersonate the pinned test-project service identity without a key.
- The Auth Admin app uses the dedicated credential; Sheets and Firestore clients retain their independent existing ADC paths.
- The Firebase Admin token checkRevoked option remains true and project ID stays pinned to the test project.
- An initial IAM Credentials request identified the ADC OAuth client project as the consumer; a per-client quota project override corrected the consumer without editing ADC.
- The runtime impersonation probe successfully obtained a short-lived service access token; no token or identity data was emitted.

## Failure causes

- None

## Remaining risks

- Actual co-owner browser login and Firebase Auth verifyIdToken with a real ID token were not performed.
- Running development server processes must be restarted manually to load the new code.
- No IAM or API setting changes were made; the existing service account role and API state were accepted as confirmed by the user.
- No Firebase Auth user lookup, payment write, issuance, Sheets write, Firestore write, or production deployment was performed.

## Recommended next work

- Restart the intended loopback development server and confirm it reaches the ready message without a safe startup error.
- Have a co-owner perform the existing login and email-verification flow, then confirm the read-only authorization check succeeds.
- Verify the three non-partner accounts remain denied and keep verifyIdToken(token, true) enabled.
