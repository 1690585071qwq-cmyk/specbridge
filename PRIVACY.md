# SpecBridge privacy and data flows

## 1. Forge-hosted key-value storage

SpecBridge stores one record per Jira issue key in Atlassian Forge KVS for the app installation. Each record holds the refined summary, acceptance criteria, readiness score, and update timestamp. An acceptance criterion includes its ID, text, completion state, optional evidence history, update source (`ui`, `agent`, or `mcp`), and update timestamp. The record also holds up to ten recent development updates. Each update includes an ID, summary, changed file paths, risks, optional branch and commit reference, source, and sync timestamp. Forge storage also holds internal revision tokens for concurrent writes, the largest criterion ID issued for the issue, and SHA-256 digests of submitted evidence for retry deduplication.

The app reads the issue key, title, plain-text description, and status from Jira when loading the issue. Jira keeps the original title, description, and status. User-provided summaries or evidence may contain excerpts from those fields.

## 2. Jira issue comments

When a user selects **Post Summary Comment**, SpecBridge writes a Jira issue comment as that user. The comment includes the refined summary or Jira issue title, readiness score, criterion IDs and text, completion states, any criterion evidence, and the latest development update summary if available.

A user can also request a comment through `sync-dev-progress` by setting `postComment: true`. That comment includes the development summary and, when supplied, branch, commit reference, changed file paths, completed criterion IDs, and open risks. Comments are stored in Jira and visible under Jira’s issue and comment permissions.

## 3. Authorized external MCP clients

A site administrator enables external MCP exposure for the installation. A user then authorizes an external MCP client through Atlassian OAuth for that site. The connected client can read the issue key, title, plain-text description, status, and SpecBridge record for issues accessible to that user. Its write tools can update the refined summary, add acceptance criteria, record or reopen criterion completion with evidence, and submit development updates with changed files, risks, branch, commit reference, and completed criterion IDs. The tools also return the updated SpecBridge record and can post a Jira development comment when requested.

Responses travel through Atlassian’s MCP endpoint to the authorized external client. The client’s handling and retention of the data it receives depend on that client and its configuration. Tests run in the developer’s local environment. SpecBridge records the evidence and development details the client submits through its tools.
