---
name: specbridge
description: >-
  Use the SpecBridge V2 Jira dev pack to prioritize stale acceptance criteria,
  run the relevant tests locally, and submit version-bound verification receipts
  through Atlassian Remote MCP.
version: 2.0.0
mcp_server: https://mcp.atlassian.com/forge/5e64de8e-198c-47ce-b2c9-cc59f247cc2a
tools:
  - get-issue-dev-pack
  - submit-ac-verification
  - toggle-ac-status
  - sync-dev-progress
  - upsert-spec-and-ac
---

# SpecBridge V2 MCP workflow

Use this workflow when an issue is tracked in SpecBridge and you need to implement, retest, or report on its acceptance criteria (ACs).

## 1. Quickstart

### Part A: In-Jira Experience

After a site administrator installs SpecBridge, open an issue and select **specbridge** from the app menu next to the issue title. The panel also works on Jira Free. On sites with Rovo enabled, **SpecBridge Delivery Architect** can refine requirements and record manual progress. [Installation and panel setup](README.md#part-a-in-jira-experience)

### Part B: External MCP Workflow

1. A site administrator enables **Expose tools to MCP-compatible apps** for **specbridge** in the site's **Connected apps** settings. Follow the alternate **Manage connections** route if the details page stalls with `ApolloError`. [Administrator setup](README.md#part-b-external-mcp-workflow)
2. Configure your client for Streamable HTTP at `https://mcp.atlassian.com/forge/5e64de8e-198c-47ce-b2c9-cc59f247cc2a`. In the OAuth flow, select the Jira site and the account whose issue permissions the client will use. The tested custom client requested `read:me`, `read:account`, `read:jira-work`, `write:jira-work`, and `offline_access`. Clients with built-in OAuth may manage scopes automatically.
3. Call `tools/list` and use the exact advertised names. A Development installation can append `_development` to the action keys. This workflow requires an installation that advertises `submit-ac-verification`. If it is absent, report that structured verification is unavailable and keep the result local. If the handshake returns `ECONNRESET`, reconnect the client.

## 2. Read the Issue Dev Pack

Call `get-issue-dev-pack` with `{ issueKey }` before changing code, running an AC test, or submitting a result. Read these fields from the response's `data`:

- `issue` and `record.refinedSummary` give the Jira context. `record.devSyncLogs` records implementation progress and open risks.
- `record.acceptanceCriteria` contains each AC's `id`, `text`, current `specHash`, `status`, and `proof`. Use the returned `id` as `acId` in write calls. `proof` is `null` when no valid structured receipt is stored.
- `actionableAcIds` contains the AC IDs in `STALE > FAILED > PENDING` order. Review the full AC list if the user asks to test a specific `MANUAL` criterion.
- `verificationSummary` contains the numeric fields `total`, `verified`, `manual`, `stale`, `failed`, and `pending`, plus `summaryLabel`. Only `VERIFIED` counts toward the verified total. `done` also includes manual completion for legacy callers.

On a `STALE` AC, `proof.verifiedText` is the requirement that was previously verified. `proof.testCaseName` identifies the last recorded test case, and `proof.commitHash` identifies the tested revision.

## 3. Stale-First and Strict Proof Write-Back

1. **Stale-First.** Start with the `STALE` IDs in `actionableAcIds`. Compare each `proof.verifiedText` with the current `text`, then use `proof.testCaseName` to find and update the relevant test. Rerun that test against the current requirement before moving on to `FAILED` and `PENDING` work.
2. **Run locally.** Capture the actual Git commit, test command, exact named test case, its outcome, and the complete command's exit code. Read the named case's result separately from the process exit code. Send a receipt for only the AC that the named case addresses.
3. **Strict Proof Write-Back.** Call `submit-ac-verification` only after local execution. Use the latest `specHash` you read before running the test as `expectedSpecHash`. Report what the test runner showed, including a `todo` or `skipped` case with exit code zero and any `failed` case. Keep unresolved risks in the progress summary.
4. **Refresh and rerun on a mismatch.** `SPEC_HASH_MISMATCH` returns `ok: false` and the current AC under `data.acceptanceCriterion`. Call `get-issue-dev-pack` again, review the new text, update the test if needed, and rerun it. Never attach the new hash to an old test result.

## 4. Exposed SpecBridge MCP Tools

The names below are the action keys. Use the names advertised by the connected installation.

### `get-issue-dev-pack`

Pass the Jira `issueKey`. The return envelope is `ApiResponse<{ issue, record, actionableAcIds, verificationSummary }>`. Use this pack before any AC write or test run.

### `submit-ac-verification`

| Argument | Type | Required | Value |
| --- | --- | --- | --- |
| `issueKey` | string | Yes | Jira issue key from the dev pack. |
| `acId` | string | Yes | Exact `record.acceptanceCriteria[].id`. |
| `expectedSpecHash` | string | Yes | The 12-character `specHash` read for the requirement the test exercised. |
| `commitHash` | string | Yes | Git revision tested, as 7–64 hexadecimal characters. Prefer the full hash. |
| `testCommand` | string | Yes | The command actually run in the local workspace. |
| `testCaseName` | string | Yes | Exact test case name shown by the runner. |
| `testCaseStatus` | string | Yes | Observed `passed`, `failed`, `todo`, or `skipped`. |
| `exitCode` | integer | Yes | Actual exit code of the test command. |
| `summary` | string | Yes | Observed result in at most 280 characters. |
| `executedAt` | string | No | Actual execution time as ISO 8601 with a timezone. The server uses receipt time when omitted. |

| Receipt outcome | Stored state |
| --- | --- |
| Matching hash, `passed`, and exit code `0` | `VERIFIED`, with `proof.verifiedSpecHash` and `proof.verifiedText` bound to the AC under test. |
| Matching hash and `todo` or `skipped` | State and proof stay unchanged, even with exit code `0`. Read `data.message` for the explanation. |
| Matching hash and `failed`, or a nonzero exit for an executed case | `FAILED` with the actual receipt. If the named case passed but the command failed, report `passed` and the actual nonzero exit code. |
| Mismatched hash | `SPEC_HASH_MISMATCH`. A previously `VERIFIED` AC becomes `STALE` and retains its proof. |

Read the stored result from `data.acceptanceCriterion` and the updated issue record from `data.record`. A successful tool response acknowledges processing. Read `acceptanceCriterion.status` for the verification outcome.

### `toggle-ac-status`

Use this for an explicitly requested manual completion or reopening. Pass `issueKey`, `acId`, and boolean `done`, plus optional `evidence` and `source`. `done: true` records `MANUAL`. Treat evidence entered here as a note. Use `submit-ac-verification` for test receipts.

### `sync-dev-progress`

Pass `issueKey` and `summary` to record implementation progress. Optional inputs include `changedFiles` and `risks` as JSON-encoded string lists, plus `branch`, `commitRef`, `source`, and boolean `postComment`. Request a Jira comment only if the user asks for one.

Omit `completedAcIds` when syncing progress or reporting test results. This legacy input can only set `MANUAL` and can replace a test-verified status with manual completion. Neither `sync-dev-progress` nor `toggle-ac-status` can mark an AC `VERIFIED`.

### `upsert-spec-and-ac`

Use this separately for authorized requirements authoring. Pass `issueKey` and at least one of `refinedSummary` or `acceptanceCriteria`. Supply criteria as a JSON-encoded string list or newline-separated text. The tool appends new criteria and preserves existing ACs and their proof.
