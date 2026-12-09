const { execFileSync, spawnSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const path = require('node:path');

const repo = path.resolve(__dirname, '..');
const testFile = 'tests/demo-readiness.test.cjs';
const verifiedText = 'With a refined summary and a description of at least 30 characters, readiness is 88 when one of two criteria is complete and the latest sync has no open risks.';

function git(...args) {
  return execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim();
}

function prepareEvidence(issueKey, acId) {
  if (!/^[A-Z][A-Z0-9_]*-[1-9]\d*$/.test(issueKey) || !/^AC-[1-9]\d*$/.test(acId)) {
    throw new Error('Provide the exact Jira issue key and AC ID returned by get-issue-dev-pack.');
  }
  if (process.stdin.isTTY) throw new Error('Pipe the get-issue-dev-pack JSON result into this command.');
  const result = JSON.parse(readFileSync(0, 'utf8').trim());
  const record = result.data?.record;
  if (result.ok !== true || record?.issueKey !== issueKey || !Array.isArray(record.acceptanceCriteria)) {
    throw new Error('The dev pack must contain the successful SpecBridge response for the selected issue.');
  }
  const criterion = record.acceptanceCriteria.find((entry) => entry.id === acId);
  if (criterion?.text !== verifiedText) {
    throw new Error('The selected AC must match the readiness assertion documented in docs/demo-evidence.md.');
  }
  if (!record.acceptanceCriteria.some((entry) => entry.id !== acId && entry.done === false)) {
    throw new Error('The demo requires a second unverified criterion.');
  }

  if (git('status', '--porcelain', '--untracked-files=no')) {
    throw new Error('Use a clean checkout so the evidence refers to the tested commit.');
  }
  const commit = git('rev-parse', 'HEAD');
  git('ls-files', '--error-unmatch', testFile, 'scripts/demo-evidence.cjs');
  const run = spawnSync(process.execPath, ['--test', '--test-reporter=tap', testFile], {
    cwd: repo,
    encoding: 'utf8',
  });
  if (run.error) throw run.error;
  process.stderr.write((run.stdout ?? '') + (run.stderr ?? ''));
  const passCount = run.stdout?.match(/^# pass (\d+)\r?$/m)?.[1];
  if (run.status !== 0 || passCount !== '1') {
    throw new Error('The readiness check did not pass. No MCP write arguments were generated.');
  }
  if (git('rev-parse', 'HEAD') !== commit || git('status', '--porcelain', '--untracked-files=no')) {
    throw new Error('The checkout changed during the test. Rerun on a clean checkout.');
  }

  const evidence = `PASS (1 test) | node --test ${testFile} | Expected readiness score 88 | Commit ${commit}`;
  if (criterion.evidence && criterion.evidence !== evidence) {
    throw new Error('This AC already has different evidence. Use a fresh demo issue to preserve its evidence.');
  }
  return { issueKey, acId, done: true, evidence, source: 'mcp' };
}

try {
  const [issueKey = '', acId = ''] = process.argv.slice(2);
  const args = prepareEvidence(issueKey, acId);
  console.log(JSON.stringify(args, null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
