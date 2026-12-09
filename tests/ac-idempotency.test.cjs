const assert = require('node:assert/strict');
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
const { upsertSpecAndAc, toggleAcStatus, getIssueDevPack } = require('../src/backend/actions/bridgeActions.ts');
const { panelHandler } = require('../src/backend/resolvers/panelResolver.ts');
if (originalTypeScriptLoader) require.extensions['.ts'] = originalTypeScriptLoader;
else delete require.extensions['.ts'];

function installForgeFixture(t, fixture) {
  const storageKey = `specbridge:issue:${fixture.issueKey}`;
  const records = new Map([[storageKey, structuredClone(fixture.record)]]);
  const revisions = new Map();
  let sharedRead;
  const metrics = { commits: 0, conflicts: 0, lostResponses: 0 };
  let dropResponse = false;

  t.mock.method(forgeApi, 'asUser', () => ({
    async requestJira(path, options) {
      assert.equal(path.value, `/rest/api/3/issue/${fixture.issueKey}?fields=summary,description,status`);
      assert.equal(options.method, undefined, 'the regression tests never post Jira comments');
      return Response.json({
        key: fixture.issueKey,
        fields: { summary: fixture.record.refinedSummary, description: fixture.description },
      });
    },
  }));

  // Keep the Forge SDK serializer and error mapping in the test path. Only its transport is replaced.
  t.mock.method(kvs.storageApi, 'apiClient', async (path, options) => {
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
      const [original] = record.acceptanceCriteria;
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
