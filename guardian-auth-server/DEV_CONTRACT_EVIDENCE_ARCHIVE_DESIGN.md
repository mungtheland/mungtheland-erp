# DEV contract-original evidence preservation design (not deployed)

Status: DESIGN ONLY — no live writes, archive adapter, contract approval, settlement, or pass issuance.

## Scope and known evidence (2026-12-01)
- DEV intake `o9JOLlM` ↔ DEV payment `2j2Z97L` link: verified in local read-only review.
- DEV signature-reference image: fetched from an allowlisted `storage.tally.so` origin, **2,978 bytes**; measured SHA-256 `3f4e6c2259532ec97f21a390e51d55687637de905cb5f58c163e4673be48a54e`. This digest was **not pinned to an immutable record**.
- Five mandatory consent selections found; this does not establish meaning, identity, authenticity, or contract signature validity.
- No trusted signed-contract package, authenticated approval event, independently verified payment evidence, or atomic issuance ledger is connected. `paymentEligible:false`, `passIssuable:false`, `contractSignedVerified:false`, `writes:0` remain mandatory.
- The DEV fixture/code refers to terms v1.1 effective 2026-12-07, while example submission dates are 2026-12-01. **No approved canonical text or evidence that the exact text was displayed at submission time has been independently verified**. Do not rewrite evidence to assert this version was accepted.

## Trust boundaries
1. **Pin approved terms before ingest.** An authorized operator reviews and approves the exact UTF-8 contract text, version, effective-date rule, full terms SHA-256, and applicable time window. The registry is server-controlled and append-only; never auto-populate from submitted Tally/Sheets answers.
2. **Capture acquisition provenance.** Record source form ID, immutable submission ID, acquisition time and verified source identity; record the original Tally submission timestamp separately from server ingest time. Authenticate inbound events using a verified provider transport or authorized server-side read. A Sheets row or URL alone does not prove a signature event.
3. **Preserve a complete evidence package**, not just a signature image: exact displayed contract text (or separately immutable terms object with digest), signed image bytes and media type, consent selections with their exact displayed wording, signer declaration, form revision identifier, acquisition/ingest timestamps, and verifiable submission provenance. Preserve original bytes, not a screenshot/redraw.
4. **Immutable storage.** Use a separate restricted DEV object store owned by the backend, versioned with conditional create/unique object keys; deny public access. Retention, legal hold, delete lifecycle and permitted staff access require explicit governance and privacy review. Do **not** store personal evidence in GitHub, test output, or a publicly linked Drive/Tally URL. Store SHA-256 manifests separately from immutable original objects, including storage generation and capture context. Prevent later overwrites and audit read/write actions.
5. **Independent retrieval verification.** A trusted reader checks exact archive provenance, original object generation, SHA-256, and the pinned approved terms SHA-256, then returns minimal booleans/reason codes. Never return original names, signatures, raw URLs, tokens, card/account details through the review API.
6. **Temporal consistency.** Verify the version actually displayed when the user submitted. An effective date after submission or a contract version first introduced later requires **explicit manual review**, not automatic invalidation or retrospective substitution.
7. **No automatic approval.** Byte consistency and terms pinning alone do not establish signer identity or meaningful acceptance. ERP approval, signed-contract authenticity, independent settlement and atomic duplicate prevention are separate, mandatory server-side proof gates.

## Proposed manifest (schema sketch, not an assertion of current data)
```json
{
  "projectId": "mungtheland-guardian-test",
  "environment": "DEV",
  "intakeSubmissionId": "<verified-ID>",
  "archiveId": "<server-issued-ID>",
  "contractId": "<server-issued-ID>",
  "sourceFormId": "<verified-source>",
  "sourceSubmissionAt": "<source-timestamp>",
  "capturedAt": "<server-UTC-timestamp>",
  "captureSource": "VERIFIED_INGESTION",
  "objectType": "SIGNED_CONTRACT_PACKAGE",
  "preservationState": "PRESERVED_IMMUTABLE",
  "version": "<independently-pinned-version>",
  "effectiveDate": "<verified-policy-date>",
  "termsSha256": "<approved-terms-hash>",
  "originalSha256": "<archived-package-hash>",
  "objectGeneration": "<immutable-storage-generation>"
}
```

## Acceptance tests before enabling any ingestion
- Reject unknown/unapproved terms version, missing exact text, changed consent wording, mismatched submission-version timeline, unauthenticated ingestion, unsupported MIME types, excessive payloads, duplicate submission IDs, and any mismatched digest.
- Enforce immutable create and independent read-back; simulate concurrent duplicate ingestion and ambiguous write outcome, then reconcile by reading trusted storage.
- Revoke access from other users; ensure no PII, tokens, signature URL, or raw image data escapes logs or API responses.
- Verify an existing DEV example stays `NEEDS_REVIEW` pending provenance, original preservation, identity and acceptance checks; all payments/issuances remain blocked.

## Existing implementation that must remain fail-closed
- `dev-tally-signature-byte-readiness.js`: read-only measurement, not evidence capture.
- `dev-contract-original-integrity.js`: synthetic checks of trusted reader interface, not a live archive.
- `dev-intake-contract-source-readiness.js`: Tally DEV response selections/URL diagnostics, not signed contract proof.
- `dev-payment-confirmation-dry-run.js`: read-only approval preflight, not settlement or pass issuance.

## Implementation sequence
A. Obtain and review the exact contract text the DEV form displayed on the example submission date. Do not silently treat a later v1.1 code fixture as the submitted contract.
B. Build a separate approved-terms registry and its version/time-bound tests using **synthetic data only**.
C. Provision an explicitly approved, restricted DEV object store with an immutable-ingestion contract and audit trail; do not write live user signatures until the privacy, retention and provenance policy is approved.
D. Add trusted readers and hash/source checks; run unit tests, read-only HTTP security tests and controlled synthetic integration tests.
E. Only then consider linking verified ERP approval and independently verified settlement events to payment confirmation, with an atomic issuance ledger.

**Never perform real payment confirmation, issue passes, modify operating Tally forms, or change production Sheets as part of this design.**


## 2026-12-01 verified public DEV Tally observation — version drift

- Live read-only browser inspection of `https://tally.so/r/OQGrdk` found **displayed contract version 1.0** and **effective date 2026-12-07**; Articles 1–8 are present. Full observed text is recorded separately in `DEV_TALLY_FORM_TERMS_OBSERVED_2026-12-01.md`.
- This contradicts the development fixture's **v1.1** default. Do **not** alter the form or retroactively treat the 2026-12-01 intake submission as acceptance of v1.1.
- The original submission of `o9JOLlM` occurred before the displayed **2026-12-07** effective date. Neither the webpage's present state nor an image hash proves which text appeared at the original submission time. Require an independent historical Tally revision or submission-time exact-text artifact before contract acceptance is evaluated.
- `dev-contract-version-observation.js` and its tests flag public-form/code version drift, later effective dates, and absence of submission-time proof. The diagnostic has **no storage or approval endpoints** and always returns `NEEDS_REVIEW` with `writes:0`.
- Fixing a code fixture to 1.0 would align the label with the present form but **would not establish what the prior submitter signed**. Future approved terms versions must be pinned with explicit validity windows, not inferred from current web content.


## DEV version registry implementation (synthetic only)

- `dev-contract-terms-version-registry.js` exposes an immutable, **unapproved** catalog: v1.0 = current public DEV Tally observation, v1.1 = code fixture. Both show `approval: NOT_VERIFIED`; neither is an approved terms pin.
- A separate `createDevContractTermsVersionRegistry` adapter requires a **trusted read-only** approved-terms registry and independently authenticated, immutable submission-time terms evidence. No actual adapter is implemented or connected.
- Checks a version-specific approved pin, authority/provenance, SHA-256 of exact canonical terms bytes, SHA-256 of the original displayed terms, chronology (`approvedAt` must precede submission), and the effective-date window. Unapproved versions, missing original evidence and any mismatch fail closed.
- Even the synthetic all-matching branch returns `status: NEEDS_REVIEW`, `contractSignedVerified:false`, `paymentEligible:false`, `passIssuable:false`, `writes:0`. A matched terms digest is not proof of identity or acceptance.
- `dev-contract-terms-version-registry.test.js` covers version distinctions, pinning, chronology, effective windows, tampering, missing evidence, untrusted sources and fail-closed behavior.
- Do **not** use the public-form observation as `VERIFIED_PROVIDER_INGESTION` evidence and do not approve or backdate v1.0/v1.1 automatically.

Manual Windows test in the separate worktree after refreshing the branch:

```powershell
cd "$HOME\mungtheland-contract-check"
git status --short
git fetch origin feature/dev-contract-archive-design
git switch --detach origin/feature/dev-contract-archive-design
cd .\guardian-auth-server
node --test .\dev-contract-terms-version-registry.test.js
npm.cmd test
```

The original developer server need not be restarted; this registry is not wired to its API.


## 2026-12-01 GCS object storage port (unit-tested mocks only)

- `dev-contract-gcs-archive-store.js`: server-side low-level Cloud Storage object storage port. NOT wired to local-server.js, Tally submission, production, or approval routes. There is no live bucket configuration and the module does not create, lock or delete buckets.
- Create-once uses the `ifGenerationMatch: 0` precondition, deriving object name from the SHA-256 of the intake submission ID (not the raw ID). Duplicate names are rejected and never overwritten. An ambiguous upload error is explicitly **unconfirmed** and never automatically retried.
- Before reading/writing, it validates a separately supplied DEV bucket name, expected project number, locked retention policy (minimum 730 days), uniform bucket-level access and public access prevention. **This is a minimum technical guard, not a legal determination of retention duration from contract termination**, and must not automatically trigger irrevocable Bucket Lock activation.
- After write, the storage port reads the same immutable generation and checks byte length and SHA-256. Reads are generation-bound and hash-checked; raw bytes are for *internal trusted server code only*, never responses to browser/API.
- A persisted object returns `PRESERVED_UNAPPROVED` and always `contractSignedVerified:false`, `paymentEligible:false`, `passIssuable:false`. It only means bytes were saved, NOT that the caller was authenticated or the submitted terms were signed.
- **Major remaining prerequisite:** separate authenticated ingestion service must bind verified provider submission evidence, the exact previously approved contract version, consent selections, signer proof, immutable package manifest, and preservation audit. The object port intentionally does not authenticate the original submission; do not call `createOnce` from HTTP handlers or Tally until the trusted ingestion gate exists.
- No real signature object, customer information, Google Cloud Storage bucket or billing action was created/modified. Unit tests exercise an in-memory *mock* GCS bucket, including 40 concurrent duplicate uploads, insecure policies, altered bytes, and ambiguous outcomes.

Local worktree test:

```powershell
cd "$HOME\mungtheland-contract-check"
git status --short
git fetch origin feature/dev-contract-archive-design
git switch --detach origin/feature/dev-contract-archive-design
cd .\guardian-auth-server
node --test .\dev-contract-gcs-archive-store.test.js
npm.cmd test
```

Expected test count: previous 786 + 9 = 795. Keep the running local DEV review server unchanged: these objects are not wired to it.


## Pre-archive provider/terms/package binding preflight (synthetic only)

- `dev-contract-archive-preflight.js` implements a **read-only, no-storage** server-side rehearsal. `inspect(intakeSubmissionId)` accepts only a DEV submission ID and does not call any write port or return raw signatures, contracts or signer names.
- Requires **three separately trusted read-only interfaces**, none of which is connected to live services:
  1. `submissionReader.readVerifiedSubmission`: independently authenticated, immutable submission-time provider evidence from the fixed DEV form slug `OQGrdk`, including exact version, revision ID, timestamps, displayed terms hash, five exact prompt hashes, package hash, signer declaration hash and signature image hash
  2. `approvedTermsReader`: independently approved, immutable version pin with valid time window and exact canonical contract text bytes, plus hashes for the five approved consent prompts
  3. `originalPackageReader.readOriginalPackageBytes`: bounded original UTF-8 JSON package with exact displayed contract text, five consent selections and full prompt texts, signature image bytes (base64), signer declaration and matching immutable form/submission references
- Reuses `dev-contract-terms-version-registry.js` with **one captured provider evidence snapshot** so the version, chronology, signed-off canonical bytes, and SHA-256 must match. Never auto-approves Tally public v1.0 or code fixture v1.1.
- Checks package SHA-256 against independently provided provider evidence, schema, project/environment, submission ID/time, source form slug/revision, exact UTF-8 terms digest, five required selected consents with approved prompt hashes, declared signer name digest, and signature image magic bytes + digest.
- Passing all these synthetic checks returns `status: PLAN_ONLY`, `reason: DEV_ARCHIVE_PREFLIGHT_PLAN_ONLY`, `archiveWriteAuthorized:false`, `contractSignedVerified:false`, `paymentEligible:false`, `passIssuable:false`, `readOnly:true`, and `writes:0`. No original bytes are returned to callers, and no GCS archive is called.
- **Security boundary:** mere presence of boolean fields in an object does not authenticate Tally. The real `submissionReader` must verify submission provenance via a trusted provider-authentication mechanism and capture immutable source evidence. `SOURCE_SLUG` is an allowlist guard, not a signature. The synthetic mock merely tests downstream rejection logic.
- The 2026-12-01 example `o9JOLlM` **must not** be fed into this preflight as if it had an independently approved displayed version. Its original displayed text/version at submission is not proven, and the current public form shows v1.0 with a later effective date.
- No user signatures or PII were written, no buckets created/locked, and the running DEV payment-review server is unchanged.

Windows regression commands (separate existing worktree):

```powershell
cd "$HOME\mungtheland-contract-check"
git status --short
git fetch origin feature/dev-contract-archive-design
git switch --detach origin/feature/dev-contract-archive-design
cd .\guardian-auth-server
node --test .\dev-contract-archive-preflight.test.js
npm.cmd test
```

Before any live integration, add authenticated ingestion, explicit approval of canonical historical terms and consent prompts, immutable source-of-truth package capture, governed bucket retention/access, server identity enforcement, and audit trails. Do not connect the low-level GCS `createOnce` directly to client or unverified form input.


## DEV Tally signed webhook verification (delivery proof only)

- The official Tally help page https://tally.so/help/webhooks documents optional webhook signing secret and `Tally-Signature` header containing a base64-encoded HMAC-SHA256 of `JSON.stringify(parsedWebhookJson)`. See Tally docs before changing this algorithm.
- `dev-tally-webhook-verifier.js` is a **pure, DEV-only factory** taking a signing secret plus **verified exact Tally internal form ID** (the `data.formId` field, which need not equal the public `OQGrdk` share slug). The factory is never enabled without both.
- Verifies bounded UTF-8 JSON, the documented signature using constant-time digest comparison, a fixed internal form ID, `FORM_RESPONSE`, event/submission IDs, creation timestamps, and bounded response-fields structure.
- The verifier deliberately returns **only non-PII identifiers and dates**. In particular it does not return raw field answers, signature URLs, names, signing secrets or full request bytes.
- A signed delivery proves only that this **delivery payload** was authenticated under the configured signing secret. It is **not proof** of immutable, unique or replay-resistant archival evidence; the result always has `sourceRecordImmutable:false`, `submissionTermsCaptured:false`, `replayProtectionSatisfied:false`, `archiveWriteAuthorized:false`, `contractSignedVerified:false`, `paymentEligible:false`, `passIssuable:false`, `writes:0`.
- The adapter is **not an inbound HTTP webhook listener**. It is **not attached** to `local-server.js`, and no actual Tally webhook endpoint, Tally API key, signing secret, cloud bucket or live test submission is created/changed.
- Prior DEV response `o9JOLlM` cannot be retroactively treated as a signed webhook event, and does not establish submission-time displayed terms.
- Before any real integration: independently verify the internal development form ID, configure signing secret only in a secure secret store, restrict endpoint to POST/JSON with body-size and timeout limits, maintain an atomic replay ledger keyed by event ID, link signed event to a verified source record and captured original terms, and confirm HTTPS ingress/network policy. Do not connect a public webhook straight to local port 8787 or directly invoke GCS createOnce.
- `dev-tally-webhook-verifier.test.js` covers signed synthetic payloads, wrong form, invalid/missing signature, tampering, invalid date/content type/body, and replay limitation. Never use real guardian/customer answers in fixtures.

Windows development-only regression:
```powershell
cd "$HOME\mungtheland-contract-check"
git status --short
git fetch origin feature/dev-contract-archive-design
git switch --detach origin/feature/dev-contract-archive-design
cd .\guardian-auth-server
node --test .\dev-tally-webhook-verifier.test.js
npm.cmd test
```


## 2026-12-01 internal form ID and durable replay ledger (not deployed)

- Read-only public DEV Tally page inspection of `https://tally.so/r/OQGrdk` exposed `var _tallyFormId = 'F1Q94W'` in initial inline JavaScript. This is the **internal** Tally form identifier; `OQGrdk` is only the public share slug. No form edits/submissions were made.
- `dev-tally-webhook-replay-ledger.js` fixes `INTAKE_FORM_ID='F1Q94W'` and privately constructs the Tally HMAC-SHA256 webhook verifier using a configured secret. The production intake form `PRzER1` and developer payment form `VpJWxM` are rejected. Do not use the share slug as `data.formId`.
- A separate **independent** HMAC ledger key derives Firestore document IDs from `projectId + formId + eventId` and `projectId + formId + submissionId`. The entire signed JSON body, names, responses, and signature secrets are **not persisted**.
- One Firestore transaction reads both hashed keys before creating two documents. Exact retransmission is ignored with zero writes; conflicting or partial history is blocked; ambiguous post-commit errors remain `writes:null` and require reconciliation. This prevents blindly replaying non-idempotent ingestion.
- The successful record only indicates delivery identity was reserved. It does **not** prove the acceptance or exact text of terms. Returned flags continue `contractSignedVerified:false`, `submissionTermsCaptured:false`, `sourceRecordImmutable:false`, `archiveWriteAuthorized:false`, `paymentEligible:false`, and `passIssuable:false`.
- The ledger is **not** wired to the live Firebase database, HTTP listener, Tally webhooks, the GCS archive, ERP, or pass issuance. No real webhook or customer data was written. The signing secret and ledger HMAC key must be supplied exclusively by a secure secrets manager and must never be committed.
- A real deployment still requires an authenticated HTTPS webhook receiver, verified internal form ID in an actual signed delivery, a restricted Firestore service identity and project/database selection, no public access, atomic recovery tests, monitoring of unresolved commit outcomes, and privacy/retention policy. The old 2026-12-01 submission `o9JOLlM` cannot be retrospectively classified as originally authenticated by this new webhook setup.
- `dev-tally-webhook-replay-ledger.test.js` uses synthetic signatures and an in-memory transaction mock for duplicate delivery, 50-way concurrency, conflict, cross-form rejection, wrong project, tampered body, and unknown commit result.

References: Tally official webhook signing/retries https://tally.so/help/webhooks ; Firebase Firestore transactions https://firebase.google.com/docs/firestore/manage-data/transactions

Windows isolated-worktree check:
```powershell
cd "$HOME\mungtheland-contract-check"
git status --short
git fetch origin feature/dev-contract-archive-design
git switch --detach origin/feature/dev-contract-archive-design
cd .\guardian-auth-server
node --test .\dev-tally-webhook-replay-ledger.test.js
npm.cmd test
```


## DEV Firebase/Firestore webhook integration readiness audit (read-only; not deployed)

- The existing `guardian-auth-server/local-server.js` binds to `127.0.0.1:8787`. It is intentionally **loopback-only** and is **not** a public HTTPS Tally webhook endpoint. Do not expose it with ad-hoc tunnels or public port-forwarding; authenticated ingress, endpoint body-size limits, secret management and monitoring must be separately designed.
- `dev-webhook-firebase-readiness.js` checks an explicit DEV project `mungtheland-guardian-test`, default Firestore database `(default)`, no production/emulator or alternate service-account JSON settings, and the expected secure Firestore client settings. It reads exactly one fixed non-customer connectivity probe document: `dev_tally_webhook_readiness_v1/connectivity-probe`.
- A successful document `get()` **only confirms that the currently authenticated ADC principal can reach and read the intended DEV Firestore database**. Missing probe document is fine. It never enumerates real customer records or exposes document contents.
- The result is always `NEEDS_REVIEW` with `readOnly:true`, `writes:0`, and all of `firestoreWriteVerified:false`, `firestoreTransactionVerified:false`, `webhookIngressVerified:false`, `webhookSecretVerified:false`, `replayLedgerReady:false`, `archiveWriteAuthorized:false`, `paymentEligible:false`, and `passIssuable:false`. Read connectivity is **not evidence of permission for transaction writes** or operational ingest safety.
- `dev-webhook-firebase-readiness-audit.js` is an independent one-shot CLI using Firebase Admin ADC, not a web server. It validates env and config before connecting, makes that single bounded Firestore read, deletes its Firebase app and suppresses raw credential errors. A Firestore read may incur minimal metered usage. It never creates buckets, Firestore docs, webhook secrets or Tally settings.
- `dev-webhook-firebase-readiness.test.js` verifies fail-closed project/database/transport/emulator/read settings, safe error redaction, and that read access cannot become write authorization.

Manual Windows check in the **separate** worktree (the existing local payment review server stays running):
```powershell
cd "$HOME\mungtheland-contract-check"
git status --short
git fetch origin feature/dev-contract-archive-design
git switch --detach origin/feature/dev-contract-archive-design
cd .\guardian-auth-server
node --test .\dev-webhook-firebase-readiness.test.js
npm.cmd test
$env:GOOGLE_CLOUD_PROJECT = "mungtheland-guardian-test"
node .\dev-webhook-firebase-readiness-audit.js
```
The CLI emits `DEV_WEBHOOK_FIREBASE_READ_AUDIT_COMPLETE; no writes` and either `DEV_FIRESTORE_READ_REACHABLE_ONLY` or a safe blocked reason. It cannot prove Firestore write access, replay ledger deployment or webhook receiver accessibility.

**Next deployment gates, not yet executed:** security review of HTTPS ingress and Tally form configuration, secret manager, explicit DEV role/IAM controls, one-time safe test webhook and transaction rehearsal with test-only records, invariant checks for contract version v1.0 vs v1.1, collection retention/access governance, and abort/rollback procedures. Never wire payment approval/issuance to webhook delivery alone.
