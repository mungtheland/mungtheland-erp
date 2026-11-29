'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createDevelopmentErpIntegration } = require('./tally-development-erp-integration');

function fixtures(count = 11) {
  return Array.from({ length: count }, (_, index) => ({
    schemaVersion: 'PARASITE_53', columnCount: 53, submissionId: `SYNTHETIC-${index + 1}`,
    cells: Array.from({ length: 53 }, (_, cell) => `SYNTHETIC-CELL-${index + 1}-${cell + 1}`)
  }));
}

test('accepts the eleven read-only development fixture snapshots without external ports', async () => {
  const integration = createDevelopmentErpIntegration({ fixtures: fixtures() });
  assert.equal(integration.kind, 'SYNTHETIC_READ_ONLY_DEVELOPMENT_INTEGRATION');
  assert.equal(integration.sourceRows, 11);
  const result = await integration.processAllInOrder(fixtures().map(row => row.submissionId));
  assert.equal(result.length, 11);
  assert.ok(result.every(row => row.status === 'COMPLETED'));
  assert.deepEqual(integration.audit(), {
    sourceRows: 11,
    states: { PENDING: 0, PROCESSING: 0, COMPLETED: 11, FAILED: 0 },
    committedIntakes: 11, issuanceCalls: 0, accountingCalls: 0,
    notificationCalls: 0, externalCalls: 0, sourceWrites: 0
  });
});

test('same submission repeated returns one completed intake; changed content conflicts', async () => {
  const integration = createDevelopmentErpIntegration({ fixtures: fixtures() });
  const id = 'SYNTHETIC-1';
  const one = await integration.process(id);
  const replay = await integration.process(id);
  assert.equal(one.status, 'COMPLETED');
  assert.equal(replay.status, 'IDEMPOTENT_REPLAY');
  await assert.rejects(integration.process(id, { contentFingerprint: 'changed' }), { code: 'SUBMISSION_CONTENT_CONFLICT' });
  assert.equal(integration.audit().committedIntakes, 1);
});

test('concurrent same-ID calls serialize to one intake', async () => {
  const integration = createDevelopmentErpIntegration({ fixtures: fixtures() });
  const results = await Promise.all(Array.from({ length: 20 }, () => integration.process('SYNTHETIC-2')));
  assert.ok(results.every(result => ['COMPLETED', 'IDEMPOTENT_REPLAY'].includes(result.status)));
  assert.equal(integration.audit().committedIntakes, 1);
});

test('failure before commit can be retried without losing source or creating duplicates', async () => {
  const integration = createDevelopmentErpIntegration({ fixtures: fixtures() });
  assert.equal((await integration.process('SYNTHETIC-3', { failAt: 'BEFORE_COMMIT' })).status, 'FAILED_RETRYABLE');
  assert.equal(integration.inspect('SYNTHETIC-3').hasApplication, false);
  assert.equal((await integration.process('SYNTHETIC-3')).status, 'COMPLETED');
  assert.equal((await integration.process('SYNTHETIC-3')).status, 'IDEMPOTENT_REPLAY');
  assert.equal(integration.audit().committedIntakes, 1);
});

test('partial processing stops for review and never auto-retries', async () => {
  const integration = createDevelopmentErpIntegration({ fixtures: fixtures() });
  assert.equal((await integration.process('SYNTHETIC-4', { failAt: 'PARTIAL' })).status, 'NEEDS_REVIEW');
  assert.equal(integration.inspect('SYNTHETIC-4').hasApplication, false);
  assert.equal((await integration.process('SYNTHETIC-4')).status, 'NEEDS_REVIEW');
  assert.equal(integration.inspect('SYNTHETIC-4').attempts, 1);
  assert.equal(integration.audit().committedIntakes, 0);
});

test('interrupted processing is resolved by reread before a retry is permitted', async () => {
  const integration = createDevelopmentErpIntegration({ fixtures: fixtures() });
  await assert.rejects(integration.process('SYNTHETIC-6', { failAt: 'INTERRUPT_AFTER_PROCESSING' }), { code: 'PROCESS_INTERRUPTED' });
  assert.equal(integration.inspect('SYNTHETIC-6').state, 'PROCESSING');
  assert.equal(integration.recover('SYNTHETIC-6').status, 'RECOVERED_RETRYABLE');
  assert.equal((await integration.process('SYNTHETIC-6')).status, 'COMPLETED');
  assert.equal(integration.audit().committedIntakes, 1);
});

test('commit followed by lost response is recovered by reread without duplicate creation', async () => {
  const integration = createDevelopmentErpIntegration({ fixtures: fixtures() });
  await assert.rejects(integration.process('SYNTHETIC-5', { failAt: 'AFTER_COMMIT_RESPONSE_LOST' }), { code: 'COMMIT_RESULT_RESPONSE_LOST' });
  assert.equal(integration.inspect('SYNTHETIC-5').state, 'COMPLETED');
  assert.equal((await integration.process('SYNTHETIC-5')).status, 'IDEMPOTENT_REPLAY');
  assert.equal(integration.audit().committedIntakes, 1);
});

test('out-of-order processing is supported and fixture source IDs are never exposed by audit', async () => {
  const rows = fixtures();
  const integration = createDevelopmentErpIntegration({ fixtures: rows });
  const reversed = await integration.processAllInOrder(rows.map(row => row.submissionId).reverse());
  assert.equal(reversed.length, 11);
  const auditText = JSON.stringify(integration.audit());
  assert.equal(auditText.includes('SYNTHETIC-1'), false);
});

test('missing ID, duplicate ID, partial row and schema drift fail closed', async () => {
  const missing = fixtures(); missing[0].submissionId = '';
  assert.throws(() => createDevelopmentErpIntegration({ fixtures: missing }), { code: 'SUBMISSION_ID_MISSING' });
  const duplicate = fixtures(); duplicate[1].submissionId = duplicate[0].submissionId;
  assert.throws(() => createDevelopmentErpIntegration({ fixtures: duplicate }), { code: 'FIXTURE_SUBMISSION_ID_DUPLICATE' });
  const partial = fixtures(); partial[0].partial = true;
  assert.throws(() => createDevelopmentErpIntegration({ fixtures: partial }), { code: 'PARTIAL_FIXTURE_BLOCKED' });
  const drift = fixtures(); drift[0].columnCount = 54; drift[0].cells.push('SYNTHETIC-54');
  assert.throws(() => createDevelopmentErpIntegration({ fixtures: drift }), { code: 'SCHEMA_DRIFT_BLOCKED' });
});

test('fixture collection must contain exactly eleven rows', () => {
  assert.throws(() => createDevelopmentErpIntegration({ fixtures: fixtures(10) }), { code: 'FIXTURE_COUNT_MUST_BE_11' });
});
