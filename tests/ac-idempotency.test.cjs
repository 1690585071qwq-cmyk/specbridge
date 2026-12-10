const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const test = require('node:test');
const forgeApi = require('@forge/api').default;
const { kvs } = require('@forge/kvs');
const ts = require('typescript');

// Compile the same TypeScript entry points used by Forge, including extensionless imports.
const originalTypeScriptLoader = require.extensions['.ts'];
require.extensions['.ts'] = (module, filename) => {
  const { outputText } = ts.transpileModule(readFileSync(filename, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
    fileName: filename,
  });
  module._compile(outputText, filename);
};
const {
  upsertSpecAndAc, toggleAcStatus, getIssueDevPack, submitAcVerification, syncDevProgress,
} = require('../src/backend/actions/bridgeActions.ts');
const { panelHandler } = require('../src/backend/resolvers/panelResolver.ts');
const { computeSpecHash } = require('../src/backend/services/verificationService.ts');
if (originalTypeScriptLoader) require.extensions['.ts'] = originalTypeScriptLoader;
else delete require.extensions['.ts'];

function installForgeFixture(t, fixture) {
  const storageKey = `specbridge:issue:${fixture.issueKey}`;
  const records = new Map([[storageKey, structuredClone(fixture.record)]]);
  const revisions = new Map();
  let sharedRead;
  let nextWriteGate;
  const metrics = { commits: 0, conflicts: 0, lostResponses: 0, jiraCalls: 0, storageCalls: 0 };
  let dropResponse = false;

  t.mock.method(forgeApi, 'asUser', () => ({
    async requestJira(path, options) {
      assert.equal(path.value, `/rest/api/3/issue/${fixture.issueKey}?fields=summary,description,status`);
      assert.equal(options.method, undefined, 'the regression tests never post Jira comments');
      metrics.jiraCalls += 1;
      if (fixture.jiraStatus) return Response.json({}, { status: fixture.jiraStatus });
      return Response.json({
        key: fixture.issueKey,
        fields: { summary: fixture.record.refinedSummary, description: fixture.description },
      });
    },
  }));

  // Keep the Forge SDK serializer and error mapping in the test path. Only its transport is replaced.
  t.mock.method(kvs.storageApi, 'apiClient', async (path, options) => {
    metrics.storageCalls += 1;
    assert.ok(metrics.jiraCalls > 0, 'Jira must be consulted before storage');
    const request = JSON.parse(options.body);
    if (path === '/api/v1/get') {
      const { key } = request;
      const value = records.get(key);
      if (sharedRead && key === storageKey) {
        const gate = sharedRead;
        gate.reads += 1;
        if (gate.reads === 2) {
          sharedRead = undefined;
          gate.release();
        }
        // Both callers receive the old record even if one proceeds to commit first.
        await gate.ready;
      }
      if (value === undefined) {
        return Response.json({ code: 'KEY_NOT_FOUND', message: 'No fixture record' }, { status: 404 });
      }
      return Response.json({ key, value });
    }

    assert.equal(path, '/api/v1/transaction');
    if (nextWriteGate) {
      const gate = nextWriteGate;
      nextWriteGate = undefined;
      gate.entered.resolve();
      await gate.release.promise;
    }
    const guard = request.set.find((operation) => operation.entityName === 'specbridge-revision');
    const record = request.set.find((operation) => operation.key === storageKey);
    assert.equal(request.set.length, 2);
    assert.equal(guard.value.revision, record.value.revision);
    assert.equal(guard.conditions.and.length, 1);
    const [condition] = guard.conditions.and;
    assert.equal(condition.property, 'revision');
    const previousRevision = revisions.get(guard.key);
    const matches = condition.condition === 'NOT_EXISTS'
      ? previousRevision === undefined
      : condition.condition === 'EQUAL_TO' && previousRevision === condition.values[0];
    if (!matches) {
      metrics.conflicts += 1;
      return Response.json({ code: 'CONDITIONAL_CHECK_FAILED', message: 'Stale revision' }, { status: 400 });
    }

    // No await separates the condition check from the paired update, as in an atomic transaction.
    records.set(record.key, record.value);
    revisions.set(guard.key, guard.value.revision);
    metrics.commits += 1;
    if (dropResponse) {
      dropResponse = false;
      metrics.lostResponses += 1;
      throw new Error('Fixture dropped the response after committing');
    }
    return new Response(null, { status: 204 });
  });

  return {
    metrics,
    shareNextRead() {
      const ready = Promise.withResolvers();
      sharedRead = { reads: 0, ready: ready.promise, release: ready.resolve };
    },
    loseNextCommitResponse() { dropResponse = true; },
    holdNextWrite() {
      const entered = Promise.withResolvers();
      const release = Promise.withResolvers();
      nextWriteGate = { entered, release };
      return { entered: entered.promise, release: release.resolve };
    },
  };
}

const time = '2026-09-02T10:11:12.000Z';

function issueFixture(issueKey, description, legacyText, evidence, backlog, progress) {
  return {
    issueKey,
    description,
    backlog,
    progress,
    record: {
      issueKey,
      refinedSummary: description,
      acceptanceCriteria: [{ id: 'AC-1', text: legacyText, done: true, evidence, updatedBy: 'mcp', updatedAt: time }],
      devSyncLogs: [{
        id: `${issueKey}-original-sync`, summary: evidence, source: 'mcp', syncedAt: time,
        changedFiles: [], risks: [],
      }],
      readinessScore: 75,
      updatedAt: time,
    },
  };
}

function textVariant(text) {
  return `  ${text.toUpperCase().replaceAll(' ', '\t\u00a0 ')}  `;
}

function assertOk(response) {
  assert.equal(response.ok, true, JSON.stringify(response));
  return response.data;
}

const fixtures = [
  issueFixture('LOGIN-27', 'Validate the OAuth login boundary for returning workstation users.',
    'Reject expired OAuth tokens', 'oauth-expiry.test.cjs passed at 2db27cb',
    ['Revoke old refresh tokens', 'Log repeated reauthentication failures', 'Redact provider credentials',
      'Test expired reset links', 'Reject missing callback states'],
    'oauth-expiry.test.cjs passed against the rotated key at d9d527c'),
  issueFixture('BILLING-604', 'Offer a finance export with matching invoice totals and regional CSV formatting.',
    'Exporter les factures réconciliées', 'invoice-totals.test.cjs passed at f78b7ef',
    ['Preserve the selected currency', 'Email the reconciliation report', 'Round invoice tax consistently',
      'Export fixtures with accented names', 'Omit void invoices from the total'],
    'invoice-totals.test.cjs passed with inclusive tax at 3b28b89'),
];

for (const fixture of fixtures) {
  test(`${fixture.issueKey} preserves completed AC and historical evidence across retries and competing writers`,
    { timeout: 5000 }, async (t) => {
      const { issueKey, record, backlog, progress } = fixture;
      const [legacy] = record.acceptanceCriteria;
      const original = { ...legacy, specHash: computeSpecHash(legacy.text), status: 'MANUAL', proof: null };
      const [newCriterion, lostResponseCriterion, shared, firstOnly, secondOnly] = backlog;
      const forge = installForgeFixture(t, fixture);
      const asRovo = { agentId: 'specbridge-regression-agent' };

      const request = {
        issueKey: ` ${issueKey.toLowerCase()} `,
        acceptanceCriteria: [textVariant(original.text), newCriterion, textVariant(newCriterion)],
      };
      const first = assertOk(await upsertSpecAndAc(request, asRovo));
      assert.deepEqual(first.addedAcIds, ['AC-2']);
      assert.deepEqual(first.record.acceptanceCriteria[0], original);
      const secondCriterion = first.record.acceptanceCriteria[1];
      assert.equal(secondCriterion.text, newCriterion);
      assert.equal(secondCriterion.done, false);
      assert.equal(secondCriterion.updatedBy, 'agent');

      const retry = assertOk(await upsertSpecAndAc(request, asRovo));
      assert.deepEqual(retry.addedAcIds, []);
      assert.deepEqual(retry.record, first.record);
      assert.equal(forge.metrics.commits, 1);

      // The panel's direct Add action shares the same normalized-text write guard.
      const panel = assertOk(await panelHandler({
        call: { functionKey: 'addAc', payload: { text: textVariant(original.text) } },
        context: { extension: { issue: { key: issueKey } } },
      }));
      assert.deepEqual(panel.acceptanceCriteria, first.record.acceptanceCriteria);
      assert.equal(forge.metrics.commits, 1);

      const requestWithLostResponse = {
        issueKey, acceptanceCriteria: [textVariant(original.text), lostResponseCriterion],
      };
      forge.loseNextCommitResponse();
      const interrupted = await upsertSpecAndAc(requestWithLostResponse, asRovo);
      assert.equal(interrupted.error?.code, 'STORAGE_ERROR');
      assert.equal(forge.metrics.lostResponses, 1);
      const afterInterrupted = assertOk(await upsertSpecAndAc(requestWithLostResponse, asRovo));
      assert.deepEqual(afterInterrupted.addedAcIds, []);
      assert.equal(afterInterrupted.record.acceptanceCriteria[2].text, lostResponseCriterion);
      assert.equal(forge.metrics.commits, 2);

      forge.shareNextRead();
      const [left, right] = (await Promise.all([
        upsertSpecAndAc({ issueKey, acceptanceCriteria: [textVariant(original.text), shared, firstOnly] }, asRovo),
        upsertSpecAndAc({ issueKey, acceptanceCriteria: [original.text, textVariant(shared), secondOnly] }, asRovo),
      ])).map(assertOk);
      assert.equal(forge.metrics.conflicts, 1, 'both writers started from the same committed revision');
      assert.equal(forge.metrics.commits, 4);
      assert.deepEqual([...left.addedAcIds, ...right.addedAcIds].sort(), ['AC-4', 'AC-5', 'AC-6']);

      const { record: afterConcurrent } = assertOk(await getIssueDevPack({ issueKey }));
      assert.deepEqual(afterConcurrent.acceptanceCriteria[0], original);
      assert.deepEqual(afterConcurrent.acceptanceCriteria.slice(1, 2), [secondCriterion]);
      assert.deepEqual(afterConcurrent.devSyncLogs, record.devSyncLogs);
      const normalizedTexts = afterConcurrent.acceptanceCriteria.map(({ text }) => text.trim().replace(/\s+/g, ' ').toLowerCase());
      assert.deepEqual(normalizedTexts.sort(), [original.text, ...backlog].map((text) => text.toLowerCase()).sort());
      assert.ok(afterConcurrent.acceptanceCriteria.slice(1).every(({ done }) => !done));

      const completed = assertOk(await toggleAcStatus({ issueKey, acId: original.id, done: true, evidence: progress }));
      const withBothProofs = completed.acceptanceCriterion;
      assert.equal(withBothProofs.evidence, `${original.evidence}\n\n${progress}`);
      for (const evidence of [original.evidence, progress]) {
        const replay = assertOk(await toggleAcStatus({ issueKey, acId: original.id, done: true, evidence }));
        assert.deepEqual(replay.acceptanceCriterion, withBothProofs);
        assert.deepEqual(replay.record.acceptanceCriteria[1], secondCriterion);
        assert.deepEqual(replay.record.devSyncLogs, record.devSyncLogs);
      }
      assert.equal(forge.metrics.commits, 5);
    });
}

function verificationFixture(...entries) {
  const issueKey = 'PROOF-17';
  const description = 'Verify the case-sensitive paths and their integration tests.';
  return {
    issueKey,
    description,
    record: {
      issueKey,
      refinedSummary: description,
      acceptanceCriteria: entries.map((entry, index) => ({
        id: `AC-${index + 1}`, done: false, updatedBy: 'ui', updatedAt: time,
        ...(typeof entry === 'string' ? { text: entry } : entry),
      })),
      devSyncLogs: [],
      readinessScore: 0,
      updatedAt: time,
    },
  };
}

function verificationRequest(issueKey, text, overrides = {}) {
  return {
    issueKey,
    acId: 'AC-1',
    expectedSpecHash: computeSpecHash(text),
    commitHash: 'b6db560357e7e311cc9d8284f97ca0d27b9a2af4',
    testCommand: 'node --test',
    testCaseName: 'target path accepts requests',
    testCaseStatus: 'passed',
    exitCode: 0,
    summary: 'The target path accepted the request.',
    ...overrides,
  };
}

function callPanel(issueKey, functionKey, payload = {}) {
  return panelHandler({
    call: { functionKey, payload },
    context: { extension: { issue: { key: issueKey } } },
  });
}

test('spec hashes collapse whitespace, keep case, and use twelve SHA-256 hex characters', () => {
  const canonical = 'Route to /Users';
  const expected = createHash('sha256').update(canonical).digest('hex').slice(0, 12);
  assert.equal(computeSpecHash(' \tRoute   to\n/Users\u00a0'), expected);
  assert.notEqual(computeSpecHash(canonical.replace('/Users', '/users')), expected);
});

test('zero-exit TODO and skipped receipts preserve pending and stale criteria without writing KVS', async (t) => {
  const pendingText = 'Validate the /Metrics endpoint';
  const staleText = 'Return data from /users';
  const previousText = 'Return data from /Users';
  const staleProof = {
    commitHash: 'b6db560', testCommand: 'node --test', testCaseName: 'fetch old endpoint',
    testCaseStatus: 'passed', exitCode: 0, summary: 'The old endpoint returned data.',
    executedAt: time, verifiedSpecHash: computeSpecHash(previousText), verifiedText: previousText,
  };
  const fixture = verificationFixture(pendingText, { text: staleText, status: 'STALE', proof: staleProof });
  const { issueKey } = fixture;
  const forge = installForgeFixture(t, fixture);
  const before = assertOk(await getIssueDevPack({ issueKey }));

  for (const testCaseStatus of ['todo', 'skipped']) {
    for (const criterion of before.record.acceptanceCriteria) {
      const request = verificationRequest(issueKey, criterion.text, { acId: criterion.id, testCaseStatus });
      const result = assertOk(await submitAcVerification(request));
      assert.match(result.message, /not run|not pass|not verif|still|unchanged|remain/i);
      assert.deepEqual(result.acceptanceCriterion, criterion);
      assert.equal(result.acceptanceCriterion.done, false);
    }
  }

  assert.equal(forge.metrics.commits, 0);
  assert.deepEqual(assertOk(await getIssueDevPack({ issueKey })), before);
});

test('editing case makes the proof stale, rejects the old hash, and accepts one idempotent fresh proof', async (t) => {
  const oldText = 'Return data from /Users';
  const newText = 'Return data from /users';
  const fixture = verificationFixture(oldText, { text: 'Keep API errors JSON', done: true });
  const { issueKey } = fixture;
  const forge = installForgeFixture(t, fixture);
  const receipt = verificationRequest(issueKey, oldText, { executedAt: time });
  const before = assertOk(await submitAcVerification(receipt));
  const [verified, unchanged] = before.record.acceptanceCriteria;
  assert.equal(verified.status, 'VERIFIED');
  assert.equal(verified.done, true);
  assert.deepEqual(verified.proof, {
    commitHash: receipt.commitHash,
    testCommand: receipt.testCommand,
    testCaseName: receipt.testCaseName,
    testCaseStatus: receipt.testCaseStatus,
    exitCode: receipt.exitCode,
    summary: receipt.summary,
    executedAt: time,
    verifiedSpecHash: receipt.expectedSpecHash,
    verifiedText: oldText,
  });

  const formatted = assertOk(await callPanel(issueKey, 'updateAcText', { acId: 'AC-1', text: 'Return  data from /Users' }));
  assert.equal(formatted.acceptanceCriteria[0].specHash, receipt.expectedSpecHash);
  assert.equal(formatted.acceptanceCriteria[0].status, 'VERIFIED');
  assert.deepEqual(formatted.acceptanceCriteria[0].proof, verified.proof);

  const edited = assertOk(await callPanel(issueKey, 'updateAcText', { acId: 'AC-1', text: newText }));
  const [stale] = edited.acceptanceCriteria;
  assert.equal(stale.text, newText);
  assert.equal(stale.specHash, computeSpecHash(newText));
  assert.equal(stale.status, 'STALE');
  assert.equal(stale.done, false);
  assert.deepEqual(stale.proof, verified.proof);
  assert.deepEqual(edited.acceptanceCriteria[1], unchanged);

  const staleReplay = await submitAcVerification(receipt);
  assert.equal(staleReplay.ok, false);
  assert.equal(staleReplay.error.code, 'SPEC_HASH_MISMATCH');
  assert.match(staleReplay.error.message, /refresh|rerun/i);
  assert.deepEqual(staleReplay.data.acceptanceCriterion, stale);
  const stalePack = assertOk(await getIssueDevPack({ issueKey }));
  assert.deepEqual(stalePack.actionableAcIds, ['AC-1']);
  assert.deepEqual(stalePack.record.acceptanceCriteria[0].proof, verified.proof);
  assert.equal(stalePack.verificationSummary.verified, 0);
  assert.equal(stalePack.verificationSummary.stale, 1);

  const freshReceipt = verificationRequest(issueKey, newText);
  const restored = assertOk(await submitAcVerification(freshReceipt));
  const current = restored.acceptanceCriterion;
  assert.equal(current.status, 'VERIFIED');
  assert.equal(current.done, true);
  assert.equal(current.proof.verifiedSpecHash, current.specHash);
  assert.equal(current.proof.verifiedText, newText);
  assert.match(current.proof.executedAt, /^\d{4}-\d{2}-\d{2}T.*Z$/);
  assert.notEqual(current.evidence, verified.evidence, 'the proof for the new spec also has compatible evidence');
  assert.ok(current.evidence.includes(verified.evidence), 'historical evidence remains searchable');
  const committed = forge.metrics.commits;
  const reloaded = assertOk(await submitAcVerification(freshReceipt));
  assert.deepEqual(reloaded.acceptanceCriterion, current);
  assert.deepEqual(reloaded.record, restored.record);
  assert.equal(forge.metrics.commits, committed);
  const currentPack = assertOk(await getIssueDevPack({ issueKey }));
  assert.equal(currentPack.verificationSummary.verified, 1);
  assert.equal(currentPack.verificationSummary.manual, 1);
  assert.deepEqual(currentPack.actionableAcIds, []);
});

test('a mismatched hash on a currently verified criterion records STALE without replacing its proof', async (t) => {
  const text = 'Return data from /Users';
  const fixture = verificationFixture(text);
  const { issueKey } = fixture;
  installForgeFixture(t, fixture);
  const { acceptanceCriterion: verified } = assertOk(await submitAcVerification(verificationRequest(issueKey, text)));

  const mismatch = await submitAcVerification(verificationRequest(issueKey, 'an outdated specification'));
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.error.code, 'SPEC_HASH_MISMATCH');
  assert.equal(mismatch.data.acceptanceCriterion.specHash, verified.specHash);
  assert.equal(mismatch.data.acceptanceCriterion.text, verified.text);
  assert.equal(mismatch.data.acceptanceCriterion.status, 'STALE');
  assert.equal(mismatch.data.acceptanceCriterion.done, false);
  assert.deepEqual(mismatch.data.acceptanceCriterion.proof, verified.proof);
  assert.deepEqual(assertOk(await getIssueDevPack({ issueKey })).record.acceptanceCriteria[0], mismatch.data.acceptanceCriterion);
});

test('failed verdicts and nonzero exits preserve honest proofs and actionable priority', async (t) => {
  const fixture = verificationFixture('Pending check', 'Fail the assertion', 'Old verified behavior', 'Nonzero exit');
  const { issueKey } = fixture;
  installForgeFixture(t, fixture);
  const [pending, assertion, oldVerified, nonzero] = fixture.record.acceptanceCriteria;
  assertOk(await submitAcVerification(verificationRequest(issueKey, oldVerified.text, { acId: oldVerified.id })));
  assertOk(await callPanel(issueKey, 'updateAcText', { acId: oldVerified.id, text: 'Changed verified behavior' }));

  const failedAssertions = [
    verificationRequest(issueKey, assertion.text, { acId: assertion.id, testCaseStatus: 'failed', exitCode: 0 }),
    verificationRequest(issueKey, nonzero.text, { acId: nonzero.id, testCaseStatus: 'passed', exitCode: 2 }),
  ];
  for (const receipt of failedAssertions) {
    const { acceptanceCriterion } = assertOk(await submitAcVerification(receipt));
    assert.equal(acceptanceCriterion.status, 'FAILED');
    assert.equal(acceptanceCriterion.done, false);
    assert.equal(acceptanceCriterion.proof.testCaseStatus, receipt.testCaseStatus);
    assert.equal(acceptanceCriterion.proof.exitCode, receipt.exitCode);
  }

  const pack = assertOk(await getIssueDevPack({ issueKey }));
  assert.deepEqual(pack.actionableAcIds, [oldVerified.id, assertion.id, nonzero.id, pending.id]);
  const { summaryLabel, ...counts } = pack.verificationSummary;
  assert.deepEqual(counts, { total: 4, verified: 0, manual: 0, stale: 1, failed: 2, pending: 1 });
  assert.match(summaryLabel, /1 stale/);
  assert.match(summaryLabel, /2 failed/);
  assert.match(summaryLabel, /1 pending/);
  assert.doesNotMatch(summaryLabel, /release/i);
});

test('legacy completion and UI, toggle and Rovo sync never count as verified without a structured receipt', async (t) => {
  const fixture = verificationFixture(
    { text: 'Previously marked complete', done: true, evidence: 'Old unstructured text' },
    'Panel check', 'External toggle', 'Agent sync',
    { text: 'Unsubstantiated imported status', done: true, status: 'VERIFIED', proof: { testCaseStatus: 'passed' } },
  );
  const { issueKey } = fixture;
  const forge = installForgeFixture(t, fixture);
  const migrated = assertOk(await getIssueDevPack({ issueKey }));
  assert.deepEqual(migrated.record.acceptanceCriteria.map(({ status }) => status),
    ['MANUAL', 'PENDING', 'PENDING', 'PENDING', 'MANUAL']);
  assert.equal(migrated.record.acceptanceCriteria[0].proof, null);
  assert.equal(migrated.record.acceptanceCriteria[4].proof, null);
  assert.equal(migrated.record.acceptanceCriteria[0].evidence, 'Old unstructured text');
  assert.equal(forge.metrics.commits, 0, 'reading legacy data does not rewrite it');
  assertOk(await callPanel(issueKey, 'toggleAc', { acId: 'AC-2', done: true }));
  assertOk(await toggleAcStatus({ issueKey, acId: 'AC-3', done: true, evidence: 'Passed at 1234567' }));
  assertOk(await syncDevProgress({ issueKey, summary: 'Marked work complete manually', completedAcIds: ['AC-4'] }, { agentId: 'regression-rovo-agent' }));

  const pack = assertOk(await getIssueDevPack({ issueKey }));
  assert.ok(pack.record.acceptanceCriteria.every(({ done, proof, status }) => done && proof === null && status === 'MANUAL'));
  assert.equal(pack.record.acceptanceCriteria[3].updatedBy, 'agent');
  assert.equal(pack.verificationSummary.manual, 5);
  assert.equal(pack.verificationSummary.verified, 0);
  assert.deepEqual(pack.actionableAcIds, []);
});

test('invalid verification payloads fail before Jira authorization or KVS access', async (t) => {
  const text = 'Return data';
  const fixture = verificationFixture(text);
  const forge = installForgeFixture(t, fixture);
  const valid = verificationRequest(fixture.issueKey, text);
  for (const field of Object.keys(valid)) {
    const payload = { ...valid };
    delete payload[field];
    const rejected = await submitAcVerification(payload);
    assert.equal(rejected.error?.code, 'VALIDATION_ERROR', `required verification input ${field}`);
  }
  const invalidValues = {
    issueKey: 'NO_NUMBER', acId: 'AC-0', expectedSpecHash: 'abc', commitHash: 'not-a-hash',
    testCommand: '   ', testCaseName: '   ', testCaseStatus: 'flaky', exitCode: 0.5,
    summary: '字'.repeat(281), executedAt: 'not an ISO timestamp',
  };
  for (const [key, value] of Object.entries(invalidValues)) {
    const rejected = await submitAcVerification({ ...valid, [key]: value });
    assert.equal(rejected.error?.code, 'VALIDATION_ERROR', `invalid ${key}`);
  }
  const agentAttempt = await submitAcVerification(valid, { agentId: 'regression-rovo-agent' });
  assert.equal(agentAttempt.error?.code, 'VALIDATION_ERROR', 'an identified Rovo agent cannot submit proof');
  const contextOnlyIssue = await submitAcVerification({ ...valid, issueKey: undefined, context: { jira: { issueKey: valid.issueKey } } });
  assert.equal(contextOnlyIssue.error?.code, 'VALIDATION_ERROR', 'the receipt must explicitly identify the issue');
  assert.equal(forge.metrics.jiraCalls, 0);
  assert.equal(forge.metrics.storageCalls, 0);
});

test('existing and new Forge entry points reject denied Jira issues before reading or writing KVS', async (t) => {
  const text = 'Permission-gated criterion';
  const fixture = { ...verificationFixture(text), jiraStatus: 404 };
  const { issueKey } = fixture;
  const forge = installForgeFixture(t, fixture);
  const panelInputs = [
    ['getPanelData', {}], ['upsertSpec', { refinedSummary: 'New summary' }],
    ['addAc', { text: 'New criterion' }], ['updateAcText', { acId: 'AC-1', text: 'New wording' }],
    ['toggleAc', { acId: 'AC-1', done: true }], ['deleteAc', { acId: 'AC-1' }], ['postSummaryComment', {}],
  ];
  const calls = [
    () => getIssueDevPack({ issueKey }),
    () => upsertSpecAndAc({ issueKey, acceptanceCriteria: ['New criterion'] }),
    () => toggleAcStatus({ issueKey, acId: 'AC-1', done: true }),
    () => syncDevProgress({ issueKey, summary: 'Finished a change', completedAcIds: ['AC-1'] }),
    () => submitAcVerification(verificationRequest(issueKey, text)),
    ...panelInputs.map(([name, payload]) => () => callPanel(issueKey, name, payload)),
  ];
  for (const invoke of calls) {
    const response = await invoke();
    assert.equal(response.ok, false);
    assert.equal(response.error?.code, 'NOT_FOUND');
    assert.match(response.error.message, /HTTP 404/);
    assert.equal(response.data, undefined);
  }
  assert.equal(forge.metrics.jiraCalls, calls.length);
  assert.equal(forge.metrics.storageCalls, 0);
});

test('a proof racing an edit loses the revision check and is rejected against the new spec', { timeout: 5000 }, async (t) => {
  const originalText = 'Return data from /Users';
  const editedText = 'Return data from /users';
  const fixture = verificationFixture(originalText);
  const { issueKey } = fixture;
  const forge = installForgeFixture(t, fixture);
  const original = assertOk(await submitAcVerification(verificationRequest(issueKey, originalText))).acceptanceCriterion;
  const gate = forge.holdNextWrite();
  const racingReceipt = verificationRequest(issueKey, originalText, { commitHash: '1234567890abcdef' });
  const racingSubmission = submitAcVerification(racingReceipt);
  try {
    await Promise.race([gate.entered, racingSubmission.then(() => assert.fail('receipt never reached the transaction'))]);
    const edited = assertOk(await callPanel(issueKey, 'updateAcText', { acId: 'AC-1', text: editedText }));
    assert.equal(edited.acceptanceCriteria[0].status, 'STALE');
  } finally {
    gate.release();
  }

  const rejected = await racingSubmission;
  assert.equal(rejected.error?.code, 'SPEC_HASH_MISMATCH');
  assert.equal(forge.metrics.conflicts, 1);
  assert.equal(forge.metrics.commits, 2);
  const { record } = assertOk(await getIssueDevPack({ issueKey }));
  assert.equal(record.acceptanceCriteria[0].status, 'STALE');
  assert.equal(record.acceptanceCriteria[0].text, editedText);
  assert.deepEqual(record.acceptanceCriteria[0].proof, original.proof);
});
