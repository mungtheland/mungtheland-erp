'use strict';

// Local development rehearsal only. The fixture reader is immutable and the
// repository is process-local memory; no Tally, Sheets, ERP, Drive or network
// ports are accepted by this module.
const ALLOWED_SCHEMA = 'PARASITE_53';
const STATES = Object.freeze(['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED']);
const MAX_FIXTURES = 11;

function integrationError(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

function digestable(value) {
  return JSON.stringify(value, Object.keys(value || {}).sort());
}

function validateFixture(row) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) throw integrationError('FIXTURE_INVALID');
  if (row.schemaVersion !== ALLOWED_SCHEMA) throw integrationError('SCHEMA_DRIFT_BLOCKED');
  if (!Number.isInteger(row.columnCount) || row.columnCount !== 53) throw integrationError('SCHEMA_DRIFT_BLOCKED');
  if (!Array.isArray(row.cells)) throw integrationError('FIXTURE_ROW_INVALID');
  if (row.cells.length > 53) throw integrationError('SCHEMA_DRIFT_BLOCKED');
  if (typeof row.submissionId !== 'string' || !row.submissionId.trim()) throw integrationError('SUBMISSION_ID_MISSING');
  if (row.partial === true) throw integrationError('PARTIAL_FIXTURE_BLOCKED');
  return Object.freeze({
    source: 'DEVELOPMENT_READ_ONLY_FIXTURE',
    schemaVersion: ALLOWED_SCHEMA,
    submissionId: row.submissionId,
    fingerprint: row.fingerprint || digestable({ schemaVersion: row.schemaVersion, cells: row.cells }),
    cellCount: row.cells.length
  });
}

function createDevelopmentErpIntegration({ fixtures, failurePlan = {} } = {}) {
  if (!Array.isArray(fixtures) || fixtures.length !== MAX_FIXTURES) throw integrationError('FIXTURE_COUNT_MUST_BE_11');
  const normalizedFixtures = fixtures.map(validateFixture);
  const initialIds = new Set();
  for (const fixture of normalizedFixtures) {
    if (initialIds.has(fixture.submissionId)) throw integrationError('FIXTURE_SUBMISSION_ID_DUPLICATE');
    initialIds.add(fixture.submissionId);
  }

  const states = new Map();
  const inFlight = new Map();
  let committedIntakes = 0;
  for (const fixture of normalizedFixtures) states.set(fixture.submissionId, {
    state: 'PENDING', fixture, application: null, attempts: 0, manualReviewRequired: false
  });

  function snapshot(id) {
    const item = states.get(id);
    if (!item) return null;
    return Object.freeze({
      state: item.state, attempts: item.attempts,
      source: item.fixture.source, schemaVersion: item.fixture.schemaVersion,
      cellCount: item.fixture.cellCount, hasApplication: Boolean(item.application),
      manualReviewRequired: item.manualReviewRequired
    });
  }

  async function process(submissionId, { contentFingerprint, failAt } = {}) {
    if (typeof submissionId !== 'string' || !submissionId.trim()) throw integrationError('SUBMISSION_ID_MISSING');
    const item = states.get(submissionId);
    if (!item) throw integrationError('FIXTURE_NOT_FOUND');
    if (contentFingerprint && contentFingerprint !== item.fixture.fingerprint) throw integrationError('SUBMISSION_CONTENT_CONFLICT');
    if (item.manualReviewRequired) return Object.freeze({ status: 'NEEDS_REVIEW', ...snapshot(submissionId) });

    // Serialize same-key work, matching the database compare-and-set contract
    // while remaining explicit that this is only process-local test behavior.
    if (inFlight.has(submissionId)) return inFlight.get(submissionId);
    const work = (async () => {
      if (item.state === 'COMPLETED') return Object.freeze({ status: 'IDEMPOTENT_REPLAY', ...snapshot(submissionId) });
      if (item.state === 'PROCESSING') throw integrationError('PROCESSING_STATE_REQUIRES_RECOVERY');
      item.attempts += 1;
      item.state = 'PROCESSING';
      await Promise.resolve();
      const inject = failAt || failurePlan[submissionId];
      if (inject === 'INTERRUPT_AFTER_PROCESSING') {
        item.state = 'PROCESSING';
        throw integrationError('PROCESS_INTERRUPTED');
      }
      if (inject === 'BEFORE_COMMIT') {
        item.state = 'FAILED';
        return Object.freeze({ status: 'FAILED_RETRYABLE', ...snapshot(submissionId) });
      }
      if (inject === 'PARTIAL') {
        // Keep the immutable source row; do not create any downstream effects.
        item.state = 'FAILED';
        item.manualReviewRequired = true;
        return Object.freeze({ status: 'NEEDS_REVIEW', ...snapshot(submissionId) });
      }
      item.application = Object.freeze({ source: item.fixture.source, schemaVersion: ALLOWED_SCHEMA });
      committedIntakes += 1;
      item.state = 'COMPLETED';
      if (inject === 'AFTER_COMMIT_RESPONSE_LOST') throw integrationError('COMMIT_RESULT_RESPONSE_LOST');
      return Object.freeze({ status: 'COMPLETED', ...snapshot(submissionId) });
    })();
    inFlight.set(submissionId, work);
    try { return await work; }
    finally { inFlight.delete(submissionId); }
  }

  async function processAllInOrder(ids) {
    if (!Array.isArray(ids) || ids.length !== normalizedFixtures.length) throw integrationError('PROCESS_ORDER_INVALID');
    return Promise.all(ids.map(id => process(id)));
  }

  function recover(submissionId) {
    const item = states.get(submissionId);
    if (!item) throw integrationError('FIXTURE_NOT_FOUND');
    if (item.state !== 'PROCESSING') return Object.freeze({ status: 'NO_RECOVERY_NEEDED', ...snapshot(submissionId) });
    if (item.application) {
      item.state = 'COMPLETED';
      return Object.freeze({ status: 'RECOVERED_COMMITTED', ...snapshot(submissionId) });
    }
    item.state = 'FAILED';
    return Object.freeze({ status: 'RECOVERED_RETRYABLE', ...snapshot(submissionId) });
  }

  return Object.freeze({
    kind: 'SYNTHETIC_READ_ONLY_DEVELOPMENT_INTEGRATION',
    sourceRows: normalizedFixtures.length,
    process, processAllInOrder, recover, inspect: snapshot,
    audit() {
      const counts = Object.fromEntries(STATES.map(state => [state, 0]));
      for (const item of states.values()) counts[item.state] += 1;
      return Object.freeze({
        sourceRows: normalizedFixtures.length, states: Object.freeze(counts),
        committedIntakes, issuanceCalls: 0, accountingCalls: 0,
        notificationCalls: 0, externalCalls: 0, sourceWrites: 0
      });
    }
  });
}

module.exports = { ALLOWED_SCHEMA, STATES, MAX_FIXTURES, validateFixture, createDevelopmentErpIntegration };
