---
name: specbridge
description: >
  End-to-end Jira-to-IDE delivery loop powered by SpecBridge over Atlassian Remote MCP.
  Pulls structured Jira issue specs and acceptance criteria (ACs), guides implementation
  and self-verification against every AC, and syncs implementation summaries, changed files,
  delivery risks, and verified AC evidence back to Jira in real time.
version: 1.0.0
compatibility:
  - Cursor
  - Claude Code
  - Windsurf
  - VS Code (MCP)
  - Any MCP-compatible AI coding client
mcp_server: https://mcp.atlassian.com/forge/5e64de8e-198c-47ce-b2c9-cc59f247cc2a
tools:
  - get-issue-dev-pack
  - upsert-spec-and-ac
  - sync-dev-progress
  - toggle-ac-status
---

# SpecBridge MCP Skill Specification

> **Bridge Jira requirements and local AI-assisted coding without tab-switching.**
> Read this skill whenever the user references a Jira issue key (e.g., `PROJ-42`, `SPEC-12`), asks to implement a Jira ticket, refine requirements/acceptance criteria, or report local development progress back to Jira via SpecBridge.

---

## 1. Quick Setup (SpecBridge Forge MCP)

Connect to the app-specific endpoint `https://mcp.atlassian.com/forge/5e64de8e-198c-47ce-b2c9-cc59f247cc2a`. A Jira site admin must enable **Expose tools to MCP-compatible apps** for the SpecBridge installation under **Connected apps**. During OAuth 2.1 authorization, select the Jira site where that installation is enabled. Tool calls use the signed-in user's Jira permissions.

### Claude Code
```bash
claude mcp add --transport http specbridge https://mcp.atlassian.com/forge/5e64de8e-198c-47ce-b2c9-cc59f247cc2a
```
Run `/mcp` inside Claude Code to complete the OAuth 2.1 browser sign-in.

### Cursor
In Cursor, add the following SpecBridge connection in `.cursor/mcp.json` or Cursor Settings → MCP.
```json
{
  "mcpServers": {
    "specbridge": {
      "url": "https://mcp.atlassian.com/forge/5e64de8e-198c-47ce-b2c9-cc59f247cc2a"
    }
  }
}
```
Place this `skill.md` at the repository root (or import it into `.cursor/rules/` / `CLAUDE.md`) so your coding agent automatically follows the SpecBridge 3-step delivery loop.

### OAuth troubleshooting

Include `offline_access` in the initial OAuth request alongside `read:me`, `read:account`, and the required Jira scopes. If the consent screen returns `invalid_request` after you approve it, check these scopes and start a new authorization flow. [Atlassian OAuth troubleshooting](https://support.atlassian.com/rovo/kb/mcp-v2-oauth-required-base-scopes-for-custom-clients/)

---

## 2. Core Data Model (Aligned with `src/shared/contracts.ts`)

Every SpecBridge Jira Issue Panel stores a `SpecBridgeRecord` keyed by `issueKey`:

- **`refinedSummary`** (`string`): Clear User Story & scoped engineering summary.
- **`acceptanceCriteria`** (`AcceptanceCriterion[]`): Atomic, testable checklist items with:
  - `id`: Stable identifier (e.g., `AC-1`, `AC-2`).
  - `text`: Concrete, verifiable requirement statement.
  - `done`: Completion status (`boolean`).
  - `evidence` *(optional)*: Concrete proof of verification (test command + result, symbol/file path, screenshot/check note).
  - `updatedBy`: Provenance tag — `'ui'` (Jira panel), `'agent'` (Rovo Agent), or `'mcp'` (external IDE client such as Cursor/Claude Code).
  - `updatedAt`: ISO-8601 timestamp.
- **`devSyncLogs`** (`DevSyncLog[]`): Development sync timeline, newest first, with `summary`, `changedFiles`, `risks`, optional `branch` and `commitRef`, `source`, and `syncedAt`.
- **`readinessScore`** (`0–100`): Delivery readiness percentage derived from completed acceptance criteria and spec completeness.

---

## 3. Standard 3-Step Delivery Loop

Whenever you work on a Jira issue with SpecBridge, **strictly execute these 3 phases in order**:

```text
+-------------------------------------------------------------------+
|  STEP 1: Pull Dev Pack  [get-issue-dev-pack]                      |
|  Fetch Jira issue context, refinedSummary, ACs, prior sync logs,  |
|  and active risks before writing a single line of code.           |
+---------------------------------+---------------------------------+
                                  |
                                  v
+-------------------------------------------------------------------+
|  STEP 2: Refine (if vague) & Implement + Self-Verify              |
|  - If refinedSummary or ACs are missing/ambiguous, propose and    |
|    write a crisp User Story + testable ACs [upsert-spec-and-ac].  |
|  - Implement code changes against every AC in the local repo.     |
|  - Run typecheck, lint, unit/integration tests, and inspect       |
|    `git status` / `git diff` to collect verifiable evidence.      |
+---------------------------------+---------------------------------+
                                  |
                                  v
+-------------------------------------------------------------------+
|  STEP 3: Sync Progress & Auto-Check Verified ACs                  |
|  - Call [sync-dev-progress] with the summary and verified AC IDs |
|    in completedAcIds. Include Git metadata and risks as needed.  |
|  - Use [toggle-ac-status] to attach per-AC evidence or reopen    |
|    a criterion when a check fails.                              |
+-------------------------------------------------------------------+
```

---

## 4. Exposed SpecBridge MCP Tools

Use the exact names returned by `tools/list` for the connected Jira site. Development adds `_development` to each action key. Production exposes the unsuffixed names in the left column. The examples below use the action keys.

| Production tool | Development tool |
| :--- | :--- |
| `get-issue-dev-pack` | `get-issue-dev-pack_development` |
| `upsert-spec-and-ac` | `upsert-spec-and-ac_development` |
| `sync-dev-progress` | `sync-dev-progress_development` |
| `toggle-ac-status` | `toggle-ac-status_development` |

### 4.1 `get-issue-dev-pack`
- **Purpose**: Retrieve the complete SpecBridge delivery pack for a Jira issue, combining Jira issue metadata/description with the stored `SpecBridgeRecord` (`refinedSummary`, `acceptanceCriteria`, `devSyncLogs`, and `readinessScore`).
- **When to Trigger**:
  - **Always first** when the user mentions a Jira issue key (e.g., `"Work on SPEC-14"` or `"Check readiness for PROJ-8"`).
  - Before proposing a refined spec (`upsert-spec-and-ac`), so you do not accidentally overwrite existing ACs or progress.
  - Before pushing a sync update (`sync-dev-progress`) or toggling an AC (`toggle-ac-status`), to confirm exact `acId` values.
- **Input Parameters**:
  | Parameter | Type | Required | Description |
  | :--- | :--- | :---: | :--- |
  | `issueKey` | `string` | **Yes** | Jira issue key in `PROJECT-123` format (e.g., `SPEC-12`). |
- **Expected Output**: `ApiResponse<{ issue: { key, summary, description, status? }, record: SpecBridgeRecord }>`.

---

### 4.2 `upsert-spec-and-ac`
- **Purpose**: Create or update the issue's `refinedSummary` (User Story / technical scope) and `acceptanceCriteria` list inside the SpecBridge Jira panel. Provide `refinedSummary`, `acceptanceCriteria`, or both.
- **When to Trigger**:
  - `get-issue-dev-pack` returns an empty `refinedSummary` or zero `acceptanceCriteria`.
  - The original Jira description is vague, underspecified, or missing edge-case validation criteria, and the user asks you to refine or break down the ticket.
  - Scope legitimately changes during implementation and the user approves updating the acceptance criteria.
- **Do NOT Trigger When**:
  - Only flipping an AC's completion checkbox (use `toggle-ac-status` instead).
  - Only reporting code changes or risks (use `sync-dev-progress` instead).
- **Input Parameters**:
  | Parameter | Type | Required | Description |
  | :--- | :--- | :---: | :--- |
  | `issueKey` | `string` | **Yes** | Target Jira issue key (e.g., `SPEC-12`). |
  | `refinedSummary` | `string` | No* | Concise User Story and technical scope statement (`As a ..., I want ..., so that ...` plus scope boundaries). (*At least one of `refinedSummary` or `acceptanceCriteria` is required.*) |
  | `acceptanceCriteria` | `string` | No* | JSON-encoded array of atomic, testable criterion strings or a newline-separated string. (*At least one of `refinedSummary` or `acceptanceCriteria` is required.*) |
  | `source` | `string` | No | Set to `mcp` for an external IDE client or `agent` for Rovo Agent. |
- **Expected Output**: `ApiResponse<{ issueKey: string, addedAcIds: string[], record: SpecBridgeRecord }>` containing generated AC IDs (`AC-1`, `AC-2`, ...) and recalculated `readinessScore`.

---

### 4.3 `sync-dev-progress`
- **Purpose**: Append a structured `DevSyncLog` entry to the Jira issue's SpecBridge timeline containing what was implemented, exact changed files, identified delivery risks, and Git branch/commit metadata, and optionally post a summary Jira comment.
- **When to Trigger**:
  - After implementing a milestone, completing a ticket, or preparing a Pull Request.
  - Whenever significant new technical risks, breaking changes, or blockers are discovered locally and need immediate visibility in Jira.
  - Before asking a human reviewer or PM to inspect the ticket.
- **Input Parameters**:
  | Parameter | Type | Required | Description |
  | :--- | :--- | :---: | :--- |
  | `issueKey` | `string` | **Yes** | Target Jira issue key (e.g., `SPEC-12`). |
  | `summary` | `string` | **Yes** | Concise engineering summary of what was implemented and verified (1–4 sentences). |
  | `changedFiles` | `string` | No | JSON-encoded array or comma/newline-separated list of repository-relative paths from `git diff --name-only` or `git status`. Pass `"[]"` if none. |
  | `risks` | `string` | No | JSON-encoded array of concrete technical risks, assumptions, migration caveats, or follow-up gaps. Pass `"[]"` if no risks remain. |
  | `branch` | `string` | No | Active Git branch name (e.g., `feat/frontend`). |
  | `commitRef` | `string` | No | Latest short commit SHA or PR reference (e.g., `c4f9a12`). |
  | `completedAcIds` | `string` | No | JSON-encoded array or comma/newline-separated list of verified AC IDs to mark complete. Use `toggle-ac-status` when you need to attach evidence to an individual AC. |
  | `postComment` | `boolean` | No | Set to `true` only when the user explicitly requests posting a Jira comment summarizing the progress (defaults to `false`). |
  | `source` | `string` | No | Set to `mcp` for an external IDE client or `agent` for Rovo Agent. |
- **Expected Output**: `ApiResponse<{ issueKey: string, logId: string, completedAcIds: string[], record: SpecBridgeRecord, commentStatus: 'not_requested' | 'posted' | 'failed', commentId?: string }>` with the new `DevSyncLog` entry and updated `readinessScore`.

These MCP arguments mark `AC-2` complete as part of the sync.

```json
{
  "issueKey": "SPEC-12",
  "summary": "Verified the successful sign-in redirect in the integration test.",
  "changedFiles": "[]",
  "risks": "[]",
  "completedAcIds": "[\"AC-2\"]",
  "postComment": false,
  "source": "mcp"
}
```

---

### 4.4 `toggle-ac-status`
- **Purpose**: Mark a specific Acceptance Criterion as complete (`done: true`) or incomplete/reopened (`done: false`), recording concrete verification `evidence` and provenance (`updatedBy: 'mcp'`).
- **When to Trigger**:
  - Immediately after verifying an AC via tests, typecheck, lint, runtime check, or explicit code inspection (`done: true` + `evidence`).
  - When a regression, failed test, or incomplete edge case invalidates a previously checked AC (`done: false` + failure explanation in `evidence`).
- **Input Parameters**:
  | Parameter | Type | Required | Description |
  | :--- | :--- | :---: | :--- |
  | `issueKey` | `string` | **Yes** | Target Jira issue key (e.g., `SPEC-12`). |
  | `acId` | `string` | **Yes** | Exact Acceptance Criterion ID returned by `get-issue-dev-pack` (e.g., `AC-1`). |
  | `done` | `boolean` | **Yes** | `true` to mark verified complete; `false` to uncheck / reopen. |
  | `evidence` | `string` | No* | Concrete verification proof (*strongly recommended whenever `done: true` or reopening*). Example: `"Verified via npm run typecheck & src/frontend/index.tsx:handleToggleAc"`. |
  | `source` | `string` | No | Set to `mcp` for an external IDE client or `agent` for Rovo Agent. |
- **Expected Output**: `ApiResponse<{ issueKey: string, acceptanceCriterion: AcceptanceCriterion, record: SpecBridgeRecord }>` with updated AC state and recalculated `readinessScore`.

---

## 5. Agent Guardrails & Verification Rules

When acting on this skill, AI coding assistants **MUST** obey the following rules:

1. **Pull Before Coding**: Always call `get-issue-dev-pack` before designing or editing code for a Jira ticket. Never guess `acId` values or requirements from memory.
2. **Evidence Over Optimism**: Never set `done: true` on an AC unless you have actually verified the implementation (code inspection + relevant build/typecheck/lint/test execution). Include concise, factual `evidence`.
3. **Truthful Git Metadata**: Populate `changedFiles`, `branch`, and `commitRef` from real local Git state (`git status`, `git diff --name-only`, `git rev-parse --abbrev-ref HEAD`, `git rev-parse --short HEAD`). Never invent filenames or commit hashes.
4. **Explicit Risk Surfacing**: If tests could not be run, mocks were used, backend contracts are pending integration, or edge cases remain unhandled, explicitly record them in `risks` inside `sync-dev-progress`.
5. **Respect Human Edits**: When calling `upsert-spec-and-ac` on a ticket that already has ACs, preserve existing completed criteria unless the user explicitly asks to replace them.
6. **Always Set Provenance**: When invoking write tools from Cursor, Claude Code, or other external MCP clients, pass `source: "mcp"` whenever supported so the Jira panel accurately badges updates as `mcp`.

---

## 6. Copy-Paste Example Prompts for Developers

Use these prompts directly in **Cursor** or **Claude Code** once Atlassian Remote MCP is connected:

### Prompt 1 — Start a Ticket (Step 1 -> Step 2)
> Use SpecBridge MCP to call `get-issue-dev-pack` for `SPEC-12`. Summarize the refined spec, list every open acceptance criterion with its ID, highlight any prior risks from `devSyncLogs`, and propose a step-by-step implementation plan in this repo before editing files.

### Prompt 2 — Refine a Vague Jira Issue into Testable ACs
> Pull `SPEC-15` using `get-issue-dev-pack`. The current ticket description is too high-level. Inspect the relevant modules in this codebase, draft a clear User Story (`refinedSummary`) and 4–6 concrete, testable acceptance criteria, and save them to Jira with `upsert-spec-and-ac` (`source: "mcp"`).

### Prompt 3 — Self-Verify Against ACs and Sync Progress Back to Jira (Step 2 -> Step 3)
> Audit my current branch against every acceptance criterion in `SPEC-12` (`get-issue-dev-pack`). Run our typecheck/lint/test suite and inspect `git diff --name-only` and the current branch and commit. Call `sync-dev-progress` with a concise summary, exact `changedFiles`, remaining `risks`, and verified `completedAcIds`. Use `toggle-ac-status` (`done: true`, `source: "mcp"`) when an AC needs its own verification evidence.

### Prompt 4 — Flag a Regression & Reopen a Failed AC
> During local testing on `SPEC-12`, the empty-state validation failed when submitting whitespace-only input. Call `toggle-ac-status` to mark `AC-3` as `done: false` with the reproduction details in `evidence`, and log the regression risk via `sync-dev-progress` so the Jira panel reflects the real status.

### Prompt 5 — Pre-PR Delivery Readiness Gate
> Run a pre-PR readiness audit for `SPEC-12`: call `get-issue-dev-pack`, verify whether `readinessScore` is 100 and all ACs have valid `evidence`, cross-check `git diff main...HEAD` for undocumented risks or unlogged files, and sync a final pre-PR snapshot with `sync-dev-progress` if anything changed since the last sync log.
