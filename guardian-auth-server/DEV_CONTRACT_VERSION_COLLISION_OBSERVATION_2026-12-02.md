# Contract evidence observation — 2026-12-02 KST

Source: user-provided ChatGPT Work read-only inspection report, not an independently authenticated provider snapshot. No customer responses, signatures, tokens or credentials are retained. This record does not approve a contract or authorize any form edits.

## Observed current public forms

- PROD PRzER1 and DEV OQGrdk: displayed version 1.0, effective date 2026-12-07.
- Work reported exact text agreement across Articles 1–8 and five required consent prompts/options, with required checkbox attributes. Signature field and signer-name required indicators observed. Missing-input submission blocking not exercised.
- ERP DEFAULT_CONTRACT_TARGET: 1.1 / 2026-12-07 (source inspected in admission-intake.js).
- Exact current full article bytes were not delivered in the Work report. The prior 2026-12-01 DEV observation is a reference only; no current-byte hash or approval inferred.

## Reported version history

Times below are screen labels, not normalized timestamps or proof of publication.
- PROD 11-26 02:59: two previews displayed 1.0 / 2026-12-07; Article 1(1) lacked the current daycare/hotel and accommodation wording.
- PROD 11-26 04:58: one preview matched current eight articles.
- PROD 11-22: eight locked records, not inspected.
- DEV 11-29 05:02: one preview displayed 1.0 / 2026-12-07 and matched current eight articles.
- No submission-time revision linkage established.

Disposition: same-version content collision observed. Version label plus effective date alone cannot identify accepted terms. Preserve historical records. Never retroactively assign 1.1 or replace a historical snapshot with the current page.

## Recommended decision (NOT APPROVED)

Prospectively designate the latest common eight-article text and five exact consent prompts/options, signer declaration and required settings as a candidate v1.1 package, with effective date 2026-12-07 subject to explicit operator approval and independent legal/operational review as needed. No substantive wording change is implied or authorized. Obtain exact current source text and a stable reviewed snapshot, bind an approved version to its content digest and revision identity, record approval and publication timestamps, and independently verify the displayed revision. Keep acceptance time separate from service effective date; do not approve pre-effective-date submissions by silently changing timestamps. DEV validation first, production publication only under separate explicit authorization. Subsequent content changes require a new version, not reuse of an approved label.

The existing dev-contract-terms-version-registry.js already requires approved pins, content SHA-256 and independently authenticated immutable submission evidence; dev-contract-archive-preflight.js checks consent prompt and signature package digests. These gates are not yet wired to trusted real adapters. admission-intake.js continues to deny VERIFIED_ACTUAL via REAL_CONTRACT_EVIDENCE_GATE_NOT_CONNECTED.

No Tally edits, Restore, Publish, submissions, deletions, paid features or customer response access in Work report. No new cloud infrastructure, settlement approval, pass issuance or deployment authorized. Current state: NEEDS_REVIEW, deploymentAllowed=false.
