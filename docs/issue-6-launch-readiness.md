# MVP 5.6 Issue #6 — 2026-12-07 Launch Readiness

Assessment basis: repository HEAD `47627024bc6d8e899d81df92a4f6f64d84cbfe6d`, branch `feature/staff-attendance-desktop`. This is a code and synthetic-test review; no live Tally, Sheets, Firebase, Apps Script, accounting, or notification operation was performed.

## Integrated feature status

| Journey or control | Result | Evidence and remaining boundary |
| --- | --- | --- |
| Admission and contract | PASS locally / BLOCKED live | `guardian-auth-server/admission-intake.js` enforces source verification, staff review, admin approval, first-visit identity check, contract evidence/version, and revision checks in a synthetic memory repository. Tally field IDs and a production repository are not connected. |
| Staff approval and role separation | PASS locally / BLOCKED live | Synthetic workflow rejects staff approval and accepts administrator approval. The live Apps Script shared-account operator selector is self-declaration, not authentication. |
| Payment confirmation and discount | BLOCKED | `src/Passes.js` exposes `mdMarkPassPaid(passId, true)` from the client. The server does not receive authoritative payment evidence or a trusted authenticated staff principal. Discount eligibility and payment proof are not connected end to end. Changing this safely requires an approved payment evidence source and identity contract. |
| Pass issuance and duplicate protection | PASS synthetic / BLOCKED live | `PassIssuancePlan.js` and the synthetic memory store validate approved fixture catalogues, payment evidence fixtures, idempotency, failure recovery, and duplicate references. There is no approved live product catalogue or enabled persistent issuance ledger. |
| Booking and booking change | PASS local / BLOCKED live | Existing booking tests cover validation and change rules. Guardian identity and production booking ownership are not connected to the ERP journey. |
| Check-in and check-out | PASS local / BLOCKED integrated live | `src/Code.js` records attendance; its `mdCheckIn` does not call automatic deduction and `mdCheckOut` does not deduct. Existing live ERP workflow remains a separate manual pass adjustment. |
| Check-in with automatic deduction | PASS in synthetic coordinator / BLOCKED live | `checkin-pass-coordinator.js` preserves attendance after a deduction error and supports same-booking retry. It is test-only and not wired to `mdCheckIn`; the two stores are not one transaction. |
| Daily, recurring, hotel, expiry, balance rules | PASS local rules / BLOCKED live | Product and attendance plan tests cover classification and eligibility using fixtures. Live product IDs and ledger mappings remain unapproved/unverified. |
| Accounting and notifications | NOT RUN; external side effects 0 | Synthetic tests and this review do not issue payment, accounting entries, messages, or notifications. These services are not part of the verified automatic issuance/check-in path. |
| Backup, recovery, privacy, operating procedures | BLOCKED / UNVERIFIED | `docs/go-live-readiness.md` still records the first scheduled backup/monitoring runs, account recovery, data-bearing restore rehearsal, and privacy/retention procedure as outstanding. |

## P0 launch blockers

1. Payment confirmation trusts a client-supplied boolean rather than a verifiable payment reference and server-authenticated reviewer. Do not treat this as evidence of payment or enable automated issuance.
2. The target automatic deduction coordinator is disconnected from the staff ERP check-in function. A local coordinator PASS does not prove the live screen deducts.
3. The development Sheets v4 path has process-local locking only. Multi-process uniqueness and distributed atomicity are not proven; do not use it for production writes.
4. No approved production product catalogue, issuance ledger, Tally field/source contract, or booking-to-attendance identifier contract is available for this journey.
5. Existing operational readiness gates for backup monitoring, account recovery, privacy/retention, and staff procedures remain open.

No production code or configuration was deployed or changed in this task. The payment/identity blockers cannot be responsibly patched into an operational path without inventing the trusted evidence/authorization contract. Keep them fail-closed and resolve them before launch approval.

## Synthetic test cases

Four synthetic journeys were added to `guardian-auth-server/mvp56-issue6-synthetic-e2e.test.js`:

1. Intake → staff review → admin approval → first-visit identity → contract → paid synthetic issuance → booking → check-in deduction → check-out with no second deduction.
2. Unauthorized approval and unpaid/unapproved issuance are rejected.
3. Deduction failure preserves check-in, then a same-booking retry completes once and replay does not deduct again.
4. Concurrent check-in calls converge on one attendance transition and one booking deduction in the in-memory harness.

These cases use synthetic identifiers and in-memory/test-only adapters. They do not validate Apps Script, Google Sheets, Firestore, real Tally, production concurrency, or external integrations.

## 2026-12-05 freeze gate

Do not approve production go-live for the integrated automation unless each item has named owner evidence and a reproducible result:

- payment evidence source, trusted reviewer identity, discount policy, and duplicate-payment rule verified;
- approved product catalogue and durable issuance ledger validated in an isolated environment;
- attendance/booking IDs align across the authoritative stores;
- check-in and deduction failure/retry behavior tested against the intended persistent adapters, including multi-process concurrency;
- staff and guardian access boundaries reviewed in the deployed configuration;
- backup schedule and alert monitor have successful scheduled-run evidence, account recovery is confirmed, and a data-bearing restore rehearsal is recorded;
- privacy notice, retention/deletion, incident response, and staff operating procedures approved;
- production deployment and cutover separately approved with a rollback owner and evidence capture.

Any unmet or unverifiable item means NO-GO for automated production issuance/deduction. Do not turn a local or synthetic PASS into a production PASS.

## Manual fallback for a limited opening

If the business elects to open while automation is blocked, an authorized operator must use the existing approved manual process and independently verify each step:

1. Receive intake through the current form; do not auto-link a person to an existing customer record before staff identity verification.
2. Review and approve admission under the current staff/administrator policy; retain the contract evidence and visit identity check separately.
3. Confirm payment against the actual payment provider/bank evidence before marking paid or issuing a pass; record the responsible operator and reference through an approved audit path.
4. Verify dog, booking, pass type, start/expiry dates, paid status, and remaining balance before manual deduction.
5. Record check-in and check-out using the existing attendance process. If deduction is uncertain, stop and reconcile the ledger before retry; never deduct twice to resolve an ambiguous response.
6. Reconcile receipts and accounting separately; do not infer a transfer, refund, or notification from an ERP preview.
7. Verify the daily backup and escalation contact at opening and closing. If backup/recovery or privacy procedures are not ready, defer service or use the owner-approved paper procedure.

This manual fallback is a procedure proposal, not evidence that all operational controls are already ready. A business owner must approve the fallback and assign staff before use.

## Decision

**NO-GO for the requested fully integrated automated opening on 2026-12-07.** The synthetic components pass, but the production path is incomplete and the P0 payment/identity, persistent issuance, and attendance-deduction integration gates are unresolved. A limited manual opening is only conditionally possible after the 2026-12-05 gate confirms the outstanding operational controls and an owner explicitly accepts the manual procedure.
