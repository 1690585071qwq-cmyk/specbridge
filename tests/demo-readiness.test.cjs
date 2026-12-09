const assert = require('node:assert/strict');
const { test } = require('node:test');
const { calculateReadinessScore } = require('../src/backend/services/specService.ts');

test('readiness is 88 with one of two criteria complete and a risk-free latest sync', () => {
  const timestamp = '2026-12-01T00:00:00.000Z';
  const record = {
    issueKey: 'DEMO-1',
    refinedSummary: 'Show reviewers which criteria have been verified.',
    readinessScore: 0,
    updatedAt: timestamp,
    acceptanceCriteria: [
      { id: 'AC-1', text: 'Show the delivery score.', done: true, updatedBy: 'mcp', updatedAt: timestamp },
      { id: 'AC-2', text: 'Show risks from the latest sync.', done: false, updatedBy: 'agent', updatedAt: timestamp },
    ],
    devSyncLogs: [
      { id: 'log-1', summary: 'Ran the local test.', changedFiles: [], risks: [], source: 'mcp', syncedAt: timestamp },
    ],
  };

  const score = calculateReadinessScore(
    'Reviewers can see delivery readiness on their Jira issue.',
    record,
  );

  assert.equal(score, 88);
});
