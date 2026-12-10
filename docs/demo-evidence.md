# Judge walkthrough

This walkthrough uses SpecBridge Forge Production **2.2.0**, frozen at [`v2.2.0-prod`](https://github.com/1690585071qwq-cmyk/specbridge/tree/v2.2.0-prod). SpecBridge ties a local test result to the exact acceptance criterion (AC) text and Git commit that were tested. The test runs on your machine. Jira shows the result you submit and flags it when the requirement changes.

## Track 1 — 90-second UI-only Check

1. Ask a site administrator to install SpecBridge from the [Production installation link in the README](../README.md#part-a-in-jira-experience). To check the installed version, open **Atlassian Administration → Apps → Sites → your site → Connected apps**. Select the **(i)** icon beside **specbridge**, then **Manage connections → Details → Vendor details**. Check for **2.2.0**.
2. Open a Jira issue you can edit. From the app menu next to the issue title, select **specbridge** (all lowercase). If the panel stays on the Forge skeleton screen on first open, refresh the issue page once.
3. Add a sample criterion with **Add AC**. Check it to see **MANUAL** and confirm the verified count stays at zero. Select **Edit** on the card, change the text, and select **Save**. Use **Post Summary Comment**, then reload the Jira issue to confirm the edited text, manual status, and comment persisted.

This track works on Jira Free and needs only the Jira panel. Use a fresh issue for Track 2 so that both demo criteria start in `PENDING`.

## Track 2 — 5-minute Full External MCP + Stale Proof Walkthrough

### Connect your MCP client and create two criteria

1. A site administrator opens **Atlassian Administration → Apps → Sites → your site → Connected apps**, selects the **(i)** icon beside **specbridge**, then opens **Manage connections → Details**. Enable **Expose tools to MCP-compatible apps** under **TOOLS**. If the direct details URL with `?product=jira` stalls with `ApolloError`, use the route through the **(i)** icon.
2. Configure your MCP client for Streamable HTTP using `https://mcp.atlassian.com/forge/5e64de8e-198c-47ce-b2c9-cc59f247cc2a`. If your client requests a Forge App ID, enter `5e64de8e-198c-47ce-b2c9-cc59f247cc2a`. Choose your Jira site and account during Atlassian OAuth. The tested custom client required `read:me`, `read:account`, `read:jira-work`, `write:jira-work`, and `offline_access`. Clients with built-in OAuth may manage scopes for you. Reconnect after a transient `ECONNRESET` during the handshake. The client can only access issues permitted by the authorizing Jira user. Open or attach the root `skill.md` as instructions for your IDE agent. [MCP setup and full tool reference](../skill.md)
3. Call `tools/list`. Production 2.2.0 advertises these names without an environment suffix:

   - `get-issue-dev-pack`
   - `submit-ac-verification`
   - `upsert-spec-and-ac`
   - `sync-dev-progress`
   - `toggle-ac-status`

4. Open **specbridge** on a fresh issue and use **Add AC** to add these two lines in order. Leave both unchecked.

   | Criterion | Exact text |
   | --- | --- |
   | AC-1 | Rate-limited requests return HTTP 429 |
   | AC-2 | Retry-After predicts when a request is admitted after the window resets |

5. Call `get-issue-dev-pack` with `{"issueKey":"DEMO-123"}`, replacing `DEMO-123` with your issue key. In `data.record.acceptanceCriteria`, match each row by text and copy its `id` and `specHash`. You should find hashes `9ec175ca46c2` for AC-1 and `c42e3f2a7430` for AC-2. Check `data.actionableAcIds` and `data.verificationSummary.summaryLabel` for both IDs and `2 pending`. Use the IDs and current hashes from your own issue in all submissions below.

### Run the first commit and write the actual results back

With Node.js 24 and Git, clone the zero-dependency example and run the real HTTP tests from the `step-1-initial` commit. [Step 1 source](https://github.com/1690585071qwq-cmyk/specbridge-demo-rate-limiter/tree/a106105b1457ab1db9101f38c7f4acdd4c1d8a8c)

```sh
git clone https://github.com/1690585071qwq-cmyk/specbridge-demo-rate-limiter.git
cd specbridge-demo-rate-limiter
git switch --detach a106105b1457ab1db9101f38c7f4acdd4c1d8a8c
node --test server.test.mjs
```

Read the named case results separately from the process exit code. Expect **1 pass, 1 todo, 0 fail**, with exit code **0**. The passing case sends five concurrent requests and checks that two receive HTTP 200, three receive HTTP 429, and every 429 has a positive integer `Retry-After` header. The limiter implements the window reset. The TODO leaves verification that the reported delay predicts admission after that reset unfinished.

After observing the pass, call `submit-ac-verification` with the payload below, using your own issue key, AC ID, and current hash. If the outcome differs, report the actual named case status and exit code.

```json
{
  "issueKey": "DEMO-123",
  "acId": "AC-1",
  "expectedSpecHash": "9ec175ca46c2",
  "commitHash": "a106105b1457ab1db9101f38c7f4acdd4c1d8a8c",
  "testCommand": "node --test server.test.mjs",
  "testCaseName": "AC-1: concurrent HTTP requests receive 200 within quota and 429 with Retry-After above it",
  "testCaseStatus": "passed",
  "exitCode": 0,
  "summary": "Five concurrent requests returned two 200s and three 429s. Every 429 included a positive integer Retry-After header."
}
```

Submit the observed TODO separately for AC-2.

```json
{
  "issueKey": "DEMO-123",
  "acId": "AC-2",
  "expectedSpecHash": "c42e3f2a7430",
  "commitHash": "a106105b1457ab1db9101f38c7f4acdd4c1d8a8c",
  "testCommand": "node --test server.test.mjs",
  "testCaseName": "AC-2 follow-up: verify that the Retry-After delay predicts admission after the window resets",
  "testCaseStatus": "todo",
  "exitCode": 0,
  "summary": "The runner reported TODO. The test of admission after the Retry-After delay did not run."
}
```

The TODO response explains why verification status is unchanged. Confirm AC-2 stays `PENDING` with `proof: null`. In Jira, select **Refresh** in the panel. The summary reads **1 verified · 1 pending**. Open **View proof** for AC-1 to inspect the named test, command, exit code, and commit. **AC-1 passed. AC-2 remains unverified.** Replay the exact AC-1 payload once while the text is unchanged. Compare the returned AC and record with the first response. The proof, evidence, and `updatedAt` stay the same.

### Change the requirement and replay the old proof

1. In Jira, select **Edit** on AC-1. Replace its text with `Rate-limited requests return HTTP 429 and return Cache-Control: no-store` and select **Save**. The card immediately turns amber and shows **STALE · SPEC CHANGED** without a page refresh. Compare the old text under **Previous verified @ a106105** with the new text under **Current spec (re-test required)**.
2. Replay the exact old AC-1 payload, including `expectedSpecHash: "9ec175ca46c2"`. Expect `ok: false` and `SPEC_HASH_MISMATCH`. The response includes the latest text and hash under `data.acceptanceCriterion`. AC-1 stays `STALE` and its previous proof stays attached.
3. Pull a fresh `get-issue-dev-pack`. Confirm `actionableAcIds` puts the stale AC-1 before pending AC-2 and the summary reads `1 stale · 1 pending`. Copy the new AC-1 hash, `b20abd4a7658` for the exact text above. In the stale AC, `proof.verifiedText` and `proof.testCaseName` still describe the previous check.

### Run the second commit and verify the revised criterion

After reading the new hash, switch the example checkout to the `step-2-no-store` commit and rerun its tests. [Step 2 source](https://github.com/1690585071qwq-cmyk/specbridge-demo-rate-limiter/tree/333a04029baf78e57887719b79052599c3bc53f8)

```sh
git switch --detach 333a04029baf78e57887719b79052599c3bc53f8
node --test server.test.mjs
```

Expect **1 pass, 1 todo, 0 fail** and exit code **0**. The updated passing case retains the quota and `Retry-After` assertions and checks for `Cache-Control: no-store` on every 429. The admission check is still TODO. Submit the new AC-1 result using the new hash and the second commit.

```json
{
  "issueKey": "DEMO-123",
  "acId": "AC-1",
  "expectedSpecHash": "b20abd4a7658",
  "commitHash": "333a04029baf78e57887719b79052599c3bc53f8",
  "testCommand": "node --test server.test.mjs",
  "testCaseName": "AC-1: concurrent HTTP requests receive 200 within quota and 429 with Retry-After and Cache-Control no-store above it",
  "testCaseStatus": "passed",
  "exitCode": 0,
  "summary": "Five concurrent requests returned two 200s and three 429s. Each 429 included a positive integer Retry-After header and Cache-Control: no-store."
}
```

Refresh the Jira panel and open **View proof** to see the new commit `333a040`. AC-1 returns to `VERIFIED`, AC-2 remains `PENDING`, and the summary returns to **1 verified · 1 pending**. Replay this new payload once and compare the entire returned record with the first response, including proof, evidence, and `updatedAt`. Pull one more dev pack to confirm that only AC-2 is actionable.

Use `submit-ac-verification` for all proof write-back. If you also want to leave a progress note, call `sync-dev-progress` without `completedAcIds` and with `postComment: false` to keep the note in SpecBridge.

## Try With Your Own Issue & AC

Open an issue you can edit, add a criterion with a clear testable outcome, and identify the local named test that covers it. Read its issue key, AC ID, and current `specHash` from `get-issue-dev-pack` before running the test. Run the test and submit the actual case outcome, process exit code, command, commit, and short observed summary with `submit-ac-verification`. Report `failed`, `todo`, or `skipped` when the runner does. Reopen **View proof** in Jira after refreshing to check the saved result.

If the requirement changes, compare its current text with `proof.verifiedText`, update the test as needed, and rerun against the latest hash. Treat `SPEC_HASH_MISMATCH` as a prompt to reread and rerun. Manual status and progress tools can record human decisions and notes, while structured verification uses `submit-ac-verification`. [Proof fields and tool behavior](../skill.md)

## Optional In-Repo Self-Check

With Node.js 24, run the readiness regression from the root of the main SpecBridge source checkout. It checks that one completed criterion out of two and a risk-free latest sync produce the expected readiness score for a fixture.

```sh
npm ci
node --test tests/demo-readiness.test.cjs
```

For the broader local suite, run `npm test`. Both commands use local fixtures and leave Jira untouched.

## Optional Rovo workflow

When **Ask Rovo** is available, **SpecBridge Delivery Architect** can draft acceptance criteria and record manual progress. The agent was exercised in an earlier development sandbox and its write behavior is covered by local tests. An end-to-end Rovo run was outside our Production 2.2.0 validation. On a site without **Ask Rovo**, or when checking the core proof workflow, use the panel to add criteria and the external client to submit test results. [Agent instructions](agent-prompts.md)
