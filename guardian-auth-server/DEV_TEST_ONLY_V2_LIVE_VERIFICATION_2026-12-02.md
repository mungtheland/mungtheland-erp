# TEST ONLY V2 token linkage — user-reported live verification, 2026-12-02 KST

Scope: isolated TEST ONLY forms 2jNe8j and OQ5zYk, local Windows single-slot SQLite, test Firebase project only. Tested code commit reported by the workflow: f9c9b7edebf2d422fc1ec5e00eea29f754b673ab. The following records summarize user-provided terminal/browser output, not independently signed provider receipts. No raw submission IDs, tokens, URLs containing secrets, personal data, response bodies or credentials are retained here.

| Check | Observed |
| --- | --- |
| Both co-owner accounts | Server permission confirmed (user report) |
| Native V2 regressions | 23, 31, 41 tests passed at respective earlier stages; final expected 52 not explicitly supplied as a complete runner log |
| Local ACL and ledger reopen | PASS |
| Locked live preflight | V2_LIVE_PREFLIGHT_VERIFIED; 3 GETs; 1 completed intake; 0 V2 submissions; 2 hidden fields; ledger empty |
| Unissued verification | V2_LEDGER_NOT_RESERVED; 0 GETs; no local write |
| Authorized one-time issue | User reached TEST ONLY V2 form; subsequent successful consume confirms reserved token existed |
| Live response mapping and first consume | V2_TOKEN_CONSUMED_TEST_ONLY; mapping and server-issued reference true; localTokenConsumed and localWriteConfirmed true; 3 GETs |
| Same process replay | TOKEN_REPLAY_BLOCKED; referenceReplayProtected true; no second consume/write |
| Restart in locked mode | ISSUANCE_ENABLED=false; DEPLOYMENT_ALLOWED=false |
| Post-restart replay | TOKEN_REPLAY_BLOCKED; referenceReplayProtected true; localTokenConsumed and localWriteConfirmed false; 3 GETs |
| External API writes / incremental spend | 0 / 0 KRW reported by local diagnostic; manual TEST ONLY submission separately authorized; not a billing audit |

Disposition: TEST ONLY single-host token linkage and replay exercise completed. Do not reissue, reset ledger, delete records, or submit again. No production or existing DEV form changes requested or performed in this step. All legal-contract, independent-settlement, ERP approval, payment eligibility, pass issuance, deployment, and broad tamper-proof flags remain false. A replay block is not proof that a later response matches the original consumed payment ID in every circumstance. SHA-256 domain-separated identifiers are not anonymization; URL bearer exposure, clock trust, concurrent external form mutation, backup rollback, multi-host durability, historical evidence and credential provenance are not established for production. Do not reuse the TEST ONLY ledger as production evidence.

## Next gate — existing contract evidence work

Reuse DEV_V11_CONTRACT_SOURCE_AUDIT_2026-12-01.md and DEV_ZERO_INITIAL_COST_CONTRACT_EVIDENCE_PLAN_2026-12-01.md. Recorded observations show v1.0 on both forms, ERP target v1.1, effective 2026-12-07; current live version not independently re-observed here. Exact approved v1.1 text and historical submission-time terms, consent semantics, signature bytes and revision provenance are still unverified. Do not retrospectively approve earlier submissions or promote the token proof into contract or settlement proof.

Next permissible investigation: read-only Work inspection of current published terms and available version history, no Restore/Publish/edit, no customer responses, no new submission. Return non-personal metadata and exact contract text through private conversation only. Existing settlement and ERP read ports remain fail-closed. New cloud resources, IAM changes, deployments and spending require separate authorization.
