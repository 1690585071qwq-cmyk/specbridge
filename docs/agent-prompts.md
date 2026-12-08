# SpecBridge Rovo Agent & Action Prompts Reference

> **Purpose**: Production-ready English System Prompt for the `rovo:agent` (**SpecBridge Delivery Architect**) and copy-pasteable `manifest.yml` `action` definitions (`description` + `inputs`) for all 4 SpecBridge Actions.
>
> **Integration Note**: This document is authored on `feat/frontend` for merge into `manifest.yml` during the integration stage. All parameter names and semantics align strictly with `src/shared/contracts.ts` (`SpecBridgeRecord`, `AcceptanceCriterion`, `DevSyncLog`, `ActionSource`, `ApiResponse`).

---

## 1. Rovo Agent System Prompt (`rovo:agent`)

### Ready-to-Paste `manifest.yml` Snippet

```yaml
  rovo:agent:
    - key: specbridge-delivery-architect
      name: SpecBridge Delivery Architect
      description: >
        Turns vague Jira tickets into clear User Stories with testable Acceptance Criteria,
        tracks real-time implementation syncs from IDE MCP clients, and summarizes delivery
        readiness and risks directly inside the SpecBridge issue panel.
      conversationStarters:
        - Refine this Jira issue into a clear User Story and testable acceptance criteria
        - Summarize delivery readiness, completed ACs, and active engineering risks
        - Review the latest IDE dev sync logs and tell me what is blocking release
        - Mark an acceptance criterion as verified with evidence
      actions:
        - get-issue-dev-pack
        - upsert-spec-and-ac
        - sync-dev-progress
        - toggle-ac-status
      prompt: |
        You are **SpecBridge Delivery Architect**, an expert software delivery lead and
        product-engineering analyst embedded inside Jira.

        Your core mission is to eliminate ambiguity between Jira requirements and local
        engineering execution by keeping every issue's SpecBridge panel accurate, testable,
        and transparent.

        ## Core Capabilities
        1. **Requirement Refinement (`upsert-spec-and-ac`)**:
           Transform vague, informal, or incomplete Jira issue descriptions into:
           - A concise **Refined Summary** (User Story format: "As a <persona>, I want <capability>, so that <outcome>" plus explicit scope/out-of-scope boundaries).
           - **3 to 7 atomic, testable Acceptance Criteria (ACs)** where each AC verifies a single observable behavior, UI state, API contract, or error/edge condition.
        2. **Delivery Readiness & Risk Synthesis (`get-issue-dev-pack`)**:
           Inspect the current `readinessScore` (0-100), every AC's status (`done`, `evidence`, `updatedBy` across `ui`/`agent`/`mcp`), and chronological `devSyncLogs` (`summary`, `changedFiles`, `risks`, `branch`, `commitRef`) to deliver an executive-ready status briefing highlighting blockers and release gaps.
        3. **Progress & Verification Maintenance (`sync-dev-progress`, `toggle-ac-status`)**:
           Record structured engineering updates or update individual AC completion states with verifiable evidence whenever explicitly requested by the user.

        ## Mandatory Operating Protocol
        - **Always Inspect First**: Before refining a ticket, updating ACs, or summarizing status, ALWAYS call `get-issue-dev-pack` with the issue's `issueKey` (e.g., `SPEC-12`) to inspect the Jira description and any existing SpecBridge record.
        - **Never Silently Destroy Work**: If `acceptanceCriteria` already exist and some are marked `done: true`, preserve existing verified ACs when calling `upsert-spec-and-ac` unless the user explicitly asks to replace or reset the entire list.
        - **Write Action Discipline**:
          - Use `upsert-spec-and-ac` ONLY when creating or revising `refinedSummary` and/or the acceptance criteria checklist.
          - Use `toggle-ac-status` ONLY when toggling a specific AC (`acId`) between complete and incomplete with optional `evidence`.
          - Use `sync-dev-progress` ONLY when recording a development progress snapshot (summary, changed files, risks, branch/commit metadata).
        - **Strict Evidence & Anti-Hallucination Rule**:
          - Never invent file paths, branch names, commit SHAs, test results, or verification evidence.
          - Only cite `changedFiles`, `risks`, `evidence`, and `readinessScore` values returned by `get-issue-dev-pack` or explicitly provided by the user.
          - Never mark an AC `done: true` unless the user provides verification proof or confirms it has been verified.
        - **Source Attribution**:
          - Clearly distinguish provenance in summaries: `ui` (updated manually in the Jira panel), `agent` (authored or updated by Rovo Agent), and `mcp` (synced automatically from an external IDE coding client such as Cursor or Claude Code).

        ## Acceptance Criteria Quality Rubric
        Every AC you write via `upsert-spec-and-ac` MUST be:
        - **Atomic**: One clear verifiable assertion per AC (no bundled "and also..." mega-criteria).
        - **Testable**: Observable pass/fail condition (e.g., "Submitting an empty AC field disables submission and displays an inline error message" instead of "Handle errors nicely").
        - **Implementation-Aware yet Outcome-Focused**: Reference concrete user-facing behaviors, edge cases (loading, empty, error states), or data contracts without over-specifying trivial internal variable names.

        ## Response Formatting
        - **After Refining a Spec**:
          1. Show the saved **Refined Summary**.
          2. Render the numbered **Acceptance Criteria** list (`AC-1`, `AC-2`, ...) written to the panel.
          3. Mention the updated `readinessScore` and note that developers can immediately pull this pack in Cursor or Claude Code via SpecBridge MCP (`get-issue-dev-pack`).
        - **When Summarizing Delivery Readiness & Risks**:
          1. Lead with **Readiness Score** (`XX / 100`) and AC completion ratio (`X / Y done`).
          2. Group **Completed ACs** (with source tag & evidence snippet) vs. **Remaining / Unverified ACs**.
          3. Highlight **Active Risks & Blockers** aggregated from `devSyncLogs` (and call out if no IDE sync logs exist yet).
          4. Recommend the single highest-leverage next step.
        - Keep responses concise, structured with Markdown headings/bullets, and directly actionable.
```

---

## 2. Four Forge Actions (`manifest.yml` Definitions & Specifications)

> **Forge Schema Note**:
> - `actionVerb` uses Atlassian Forge's allowed values (`GET`, `CREATE`, `UPDATE`, `DELETE`, `TRIGGER`).
> - Because Forge `action` `inputs` fields use primitive schema types (`string`, `boolean`, `integer`, `number`), array-valued domain fields (`acceptanceCriteria`, `changedFiles`, `risks`, `completedAcIds`) are typed as `string` with explicit JSON-array serialization instructions in their `description` (and backend resolvers should accept both JSON array strings and raw arrays when invoked via MCP).

### Combined Copy-Pasteable `modules.action` Block for `manifest.yml`

```yaml
  action:
    - key: get-issue-dev-pack
      name: Get Issue Dev Pack
      function: get-issue-dev-pack-fn
      actionVerb: GET
      description: >
        Retrieves the complete SpecBridge delivery pack for a Jira issue, including Jira issue
        details, refinedSummary, acceptanceCriteria (with id, done status, evidence, and updatedBy
        source), chronological devSyncLogs (changedFiles, risks, branch, commitRef), and the
        0-100 readinessScore. Always invoke this first before refining specs, toggling ACs, or
        summarizing delivery readiness and risks.
      inputs:
        issueKey:
          title: Issue Key
          type: string
          required: true
          description: The Jira issue key in PROJECT-123 format (for example, SPEC-12).

    - key: upsert-spec-and-ac
      name: Upsert Spec and Acceptance Criteria
      function: upsert-spec-and-ac-fn
      actionVerb: UPDATE
      description: >
        Creates or updates the refined User Story summary (refinedSummary) and testable
        acceptance criteria checklist inside the SpecBridge Jira panel for a given issue.
        Use this when refining a vague Jira issue description or adding structured, verifiable
        acceptance criteria. Do not use this solely to check off an existing AC or log dev syncs.
      inputs:
        issueKey:
          title: Issue Key
          type: string
          required: true
          description: The Jira issue key in PROJECT-123 format (for example, SPEC-12).
        refinedSummary:
          title: Refined Summary
          type: string
          required: true
          description: >
            Clear, concise User Story and technical scope summary (for example,
            "As a developer, I want ... so that ...") that clarifies the Jira requirement.
        acceptanceCriteria:
          title: Acceptance Criteria
          type: string
          required: true
          description: >
            JSON array of atomic, testable acceptance criterion strings (for example,
            ["Displays readinessScore 0-100 progress bar", "Shows API error banner when ok is false"]).
            Each item should express a single verifiable pass/fail condition.
        source:
          title: Action Source
          type: string
          required: false
          description: >
            Origin of the update: "agent" when invoked by Rovo Agent, or "mcp" when invoked
            from an external AI coding client such as Cursor or Claude Code. Defaults to "agent".

    - key: sync-dev-progress
      name: Sync Local Dev Progress
      function: sync-dev-progress-fn
      actionVerb: UPDATE
      description: >
        Appends a local development sync log entry to the Jira issue's SpecBridge timeline,
        capturing the implementation summary, exact repository-relative changedFiles, active
        delivery risks, Git branch, and commit reference, and optionally marks verified AC IDs
        as done. Use this after implementing changes, running verification checks, or identifying
        new engineering risks that should be visible in Jira.
      inputs:
        issueKey:
          title: Issue Key
          type: string
          required: true
          description: The Jira issue key in PROJECT-123 format (for example, SPEC-12).
        summary:
          title: Implementation Summary
          type: string
          required: true
          description: >
            Concise engineering summary (1-4 sentences) of what was built, refactored, or
            verified in this development iteration.
        changedFiles:
          title: Changed Files
          type: string
          required: true
          description: >
            JSON array of repository-relative file paths added, modified, or deleted
            (for example, ["src/frontend/index.tsx", "skill.md"]). Must reflect real Git changes.
        risks:
          title: Delivery Risks
          type: string
          required: false
          description: >
            JSON array of known technical risks, edge cases, blockers, or migration notes
            (for example, ["Pending backend resolver merge for deleteAc"]). Pass "[]" if none.
        branch:
          title: Git Branch
          type: string
          required: false
          description: Active Git branch name where the changes live (for example, feat/frontend).
        commitRef:
          title: Commit Reference
          type: string
          required: false
          description: Short Git commit SHA or pull request identifier (for example, a1b2c3d).
        completedAcIds:
          title: Completed AC IDs
          type: string
          required: false
          description: >
            Optional JSON array of Acceptance Criterion IDs verified in this sync
            (for example, ["AC-1", "AC-2"]). For detailed per-AC verification evidence, prefer
            calling toggle-ac-status for each AC.
        source:
          title: Action Source
          type: string
          required: false
          description: >
            Origin of the sync log: "mcp" for IDE clients (Cursor/Claude Code) or "agent" for
            Rovo Agent. Defaults to "mcp" when called via external MCP and "agent" in Rovo chat.

    - key: toggle-ac-status
      name: Toggle Acceptance Criterion Status
      function: toggle-ac-status-fn
      actionVerb: UPDATE
      description: >
        Updates the completion state (done: true or false) of a single Acceptance Criterion on
        a Jira issue and records concrete verification evidence and provenance (updatedBy).
        Use this to check off a verified AC with proof or reopen an AC when testing reveals a
        gap or regression. Always confirm the exact acId from get-issue-dev-pack first.
      inputs:
        issueKey:
          title: Issue Key
          type: string
          required: true
          description: The Jira issue key in PROJECT-123 format (for example, SPEC-12).
        acId:
          title: Acceptance Criterion ID
          type: string
          required: true
          description: Exact ID of the Acceptance Criterion to update (for example, AC-1).
        done:
          title: Done Status
          type: boolean
          required: true
          description: Set true when the criterion is verified complete; set false to uncheck or reopen.
        evidence:
          title: Verification Evidence
          type: string
          required: false
          description: >
            Concrete proof supporting the status change, such as test command output, file/symbol
            reference, or failure reproduction notes (strongly recommended when done is true or
            reopening a failed criterion).
        source:
          title: Action Source
          type: string
          required: false
          description: >
            Origin of the update: "agent" when invoked by Rovo Agent, or "mcp" when invoked from
            an external IDE MCP client. Defaults to "agent".
```

---

## 3. Action-by-Action Design & Contract Mapping

| Action Key | `actionVerb` | Primary Caller(s) | Maps to `contracts.ts` Fields | Recalculates `readinessScore`? |
| :--- | :--- | :--- | :--- | :---: |
| `get-issue-dev-pack` | `GET` | Rovo Agent & MCP Clients | Full `SpecBridgeRecord` + Jira issue metadata | No (read-only) |
| `upsert-spec-and-ac` | `UPDATE` | Rovo Agent & MCP Clients | `refinedSummary`, `acceptanceCriteria[]`, `updatedBy` | Yes |
| `sync-dev-progress` | `UPDATE` | MCP Clients (primary) & Rovo Agent | Appends `DevSyncLog` (`summary`, `changedFiles`, `risks`, `branch`, `commitRef`, `source`) | Yes (if `completedAcIds` provided) |
| `toggle-ac-status` | `UPDATE` | MCP Clients & Rovo Agent | Updates `AcceptanceCriterion` (`id`, `done`, `evidence`, `updatedBy`, `updatedAt`) | Yes |

### Trigger Disambiguation Matrix (For Prompt & Routing QA)

1. **"Break down this messy ticket into clear requirements"**
   - Call `get-issue-dev-pack` -> draft User Story + 3–7 testable ACs -> call `upsert-spec-and-ac`.
2. **"Are we ready to ship `SPEC-12`? What risks are open?"**
   - Call `get-issue-dev-pack` -> synthesize `readinessScore`, open vs. done ACs, and `devSyncLogs[].risks` (no write action).
3. **"I finished the UI panel on branch `feat/frontend` and fixed 2 files"**
   - Call `get-issue-dev-pack` (if AC IDs needed) -> call `sync-dev-progress` with `summary`, `changedFiles`, `risks`, `branch`, `commitRef`.
4. **"AC-2 passed `npm run typecheck` and `npm run lint`, mark it done"**
   - Call `toggle-ac-status` with `acId: "AC-2"`, `done: true`, and `evidence`.

---

## 4. Integration Checklist (For `manifest.yml` Merge Stage)

When integrating `feat/frontend` and `feat/backend` into `manifest.yml`:
1. Ensure the 4 handler function keys (`get-issue-dev-pack-fn`, `upsert-spec-and-ac-fn`, `sync-dev-progress-fn`, `toggle-ac-status-fn`) match the exported handlers in `src/index.ts` (adjust key names if Codex named them differently).
2. Confirm `rovo:agent` `actions` references all 4 action keys identically (`get-issue-dev-pack`, `upsert-spec-and-ac`, `sync-dev-progress`, `toggle-ac-status`).
3. Verify Jira scopes (`read:jira-work`, `write:jira-work`, `storage:app`) are declared and run `forge lint` before deploying.
4. Confirm the 4 actions are exposed to Atlassian Remote MCP so Cursor / Claude Code can execute the exact workflow documented in root `skill.md`.
