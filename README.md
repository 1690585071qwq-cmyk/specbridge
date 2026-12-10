# SpecBridge for Codegeist 2026

SpecBridge records IDE-submitted local test proofs and commit SHAs on individual Jira acceptance criteria—and when a requirement changes, past proof stays auditable while no longer signing off on the updated requirement.

- **Per-AC Proof & Anti-False-Green Guardrails** let reviewers see which acceptance criteria (ACs) were tested, a check that issue-level PR or CI links, comments, and readiness scores leave to the reviewer. A run with `1 pass / 1 todo` can exit `0`, so `submit-ac-verification` requires a matching spec hash, `exitCode === 0`, and `testCaseStatus === "passed"` for `VERIFIED`.
- **Spec-Hash Binding & Stale Proof** mark a verified criterion `STALE · SPEC CHANGED` when an edit changes its case-sensitive, whitespace-normalized `specHash`, preserving its prior proof and `verifiedText` as the conditional Forge KVS update rejects old-hash receipts with `SPEC_HASH_MISMATCH`.
- **Idempotent, Zero-Egress, Permission-First `rovo:mcp`** leaves records unchanged on identical replays and checks Jira issue access through `api.asUser().requestJira(...)` before reaching KVS, with no external backend or egress and only the declared `read:jira-work`, `write:jira-work`, and `storage:app` scopes.

## Quickstart

### Part A. In-Jira Experience

#### Track 1 — 90-second UI-only Check

[Install SpecBridge for Jira (Production)](https://developer.atlassian.com/console/install/5e64de8e-198c-47ce-b2c9-cc59f247cc2a?signature=AYABeI8EBvwt70lxdM93qNJ1yMEAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBWNmez5L8U8rmL7w86p5TTgAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDEniqH5vstcbzfySqwIBEIA7Vm1eCBAXo34zwuvKEBWHytJwUzTjcAdag17mRATdlgJ%2BCHCEJWCgWoQeTTocU6dIp322bTDNTBR%2F%2FIsAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgH0XMVuj%2FC9QNGmmol%2FXGJ%2FAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQM3OFc668RSeIh9FdmAgEQgDtP3wAbKf%2FrvxLAJlMQ7Dnawz9GFGviPd6Sqx6%2BJLXSbxUUx9iagaIBH2T7yifthTdZS%2FTsAv6BTN7ByAAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAXh802PEvKPfzbwf1dq%2BycgAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAw7LzOwluuwV%2BEvPEMCARCAOxNrnANYjS%2Bvnl39PLy1zYS8lvs8%2FTbX6nT8KamVl0VGjagXcaY1jKh8%2FSoY6n32cBNWMHJ9K3dflUyUAgAAAAAMAAAQAAAAAAAAAAAAAAAAADzRTa468NbivdwpL5B6ArP%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADKFrKEJQoesSQec8eBwOJeh6Px5sQa2ebnMEIyKQshRTIww0PgjWwzrSeoCcGzjrwghn8b5ESjOIWHKSQhZpUegyVg%3D&product=jira)

1. Have a Jira site administrator install SpecBridge with the Production link. The panel works on Jira Cloud, including Jira Free, and this track requires only the Jira installation.
2. Open a Jira work item. From the app menu beside the issue title, select **specbridge** (all lowercase). If the first open stalls on the Forge loading skeleton, reload the issue page once.
3. Add an AC, select **Edit**, change its text, and select **Save**. Check the AC and observe **MANUAL** in the panel. **VERIFIED** is reserved for a passing receipt bound to the current AC.
4. Select **Post Summary Comment**. Reload the issue page and confirm that the edited AC, its manual status, and the Jira comment persist.

### Part B. External MCP Workflow

#### Track 2 — 5-minute Full External MCP + Stale Proof Walkthrough

**Set up the site and client**

1. In **Atlassian Administration → Apps → Sites → your site → Connected apps**, locate **specbridge** and use **(i) information icon → Manage connections → Details**. Check **Vendor details** for Production `2.2.0`. Then, at the bottom of **Details**, turn on **Expose tools to MCP-compatible apps** under **TOOLS**. Use this route from the start. Clicking directly through to a details URL with `?product=jira` can leave the page spinning with `ApolloError`.
2. Configure an external Streamable HTTP MCP client with the values below. Select the installed Jira site and authorize the Jira account whose issue permissions the client should use. If the handshake returns `ECONNRESET`, reconnect. Open or attach the repository's root `skill.md` as instructions in your IDE agent's current session. [SpecBridge MCP skill](skill.md)
3. Call `tools/list` to confirm the five unsuffixed Production names `get-issue-dev-pack`, `submit-ac-verification`, `toggle-ac-status`, `sync-dev-progress`, and `upsert-spec-and-ac`.

| Connection setting | Production value |
| --- | --- |
| Forge MCP server endpoint | `https://mcp.atlassian.com/forge/5e64de8e-198c-47ce-b2c9-cc59f247cc2a` |
| Forge app ID | `5e64de8e-198c-47ce-b2c9-cc59f247cc2a` |
| OAuth scopes used by the tested custom client | `read:me`, `read:account`, `read:jira-work`, `write:jira-work`, `offline_access` |

The tested custom client required `offline_access` on the initial OAuth request. Clients with built-in OAuth may manage their own scopes.

**Run the public two-commit demo**

Use the public Node.js rate limiter repository and run the tests locally. [Rate limiter demo repository](https://github.com/1690585071qwq-cmyk/specbridge-demo-rate-limiter)

1. Create a fresh Jira work item and add these two ACs in its **specbridge** panel. Leave both open.

   - AC-1 · `Rate-limited requests return HTTP 429`
   - AC-2 · `Retry-After predicts when a request is admitted after the window resets`

2. Call `get-issue-dev-pack` with your `issueKey` and read `data.record.acceptanceCriteria`. For each AC, use the returned `id` as `acId` and its `specHash` as `expectedSpecHash`. Check out `step-1-initial` at `a106105b1457ab1db9101f38c7f4acdd4c1d8a8c` and run `node --test server.test.mjs`. Expect `1 pass / 1 todo` and exit code `0`. The server already resets its rate-limit window. The deliberate TODO covers waiting for `Retry-After` and then making a follow-up request to verify admission. **AC-1 passed. AC-2 remains unverified.**
3. Send the observed result to `submit-ac-verification` for AC-1. In the example below, replace the illustrative issue key, ID, and hash with the actual values. Refresh the panel to see green **VERIFIED**. Open **View proof** to see the command, SHA, and summary. The top of the panel shows `1 verified · 1 pending`.

   ```json
   {
     "issueKey": "YOUR-123",
     "acId": "AC-1",
     "expectedSpecHash": "9ec175ca46c2",
     "commitHash": "a106105b1457ab1db9101f38c7f4acdd4c1d8a8c",
     "testCommand": "node --test server.test.mjs",
     "testCaseName": "AC-1: concurrent HTTP requests receive 200 within quota and 429 with Retry-After above it",
     "testCaseStatus": "passed",
     "exitCode": 0,
     "summary": "Five concurrent requests returned two 200s and three 429s. Each 429 carried a positive-integer Retry-After header."
   }
   ```

4. Send a separate receipt for AC-2 using its own ID and hash, the test case name `AC-2 follow-up: verify that the Retry-After delay predicts admission after the window resets`, `testCaseStatus: "todo"`, `exitCode: 0`, and a summary that the test runner reported TODO. Confirm `PENDING` and `proof: null`. Replay the exact AC-1 payload and confirm that the issue record and its evidence stay identical.
5. On AC-1, select **Edit**, replace the text with `Rate-limited requests return HTTP 429 and return Cache-Control: no-store`, and select **Save**. The panel immediately shows amber **STALE · SPEC CHANGED** without a refresh. Compare **Previous verified @ a106105** with **Current spec (re-test required)**. AC-2 remains pending. Replay the original passing payload with the old `expectedSpecHash`. Expect `ok: false` and `SPEC_HASH_MISMATCH`, with the latest `specHash` and text in `data.acceptanceCriterion`. AC-1 stays `STALE` with its previous proof intact.
6. Call `get-issue-dev-pack` again. Confirm `actionableAcIds` puts AC-1 (`STALE`) ahead of AC-2 (`PENDING`) and copy AC-1's new `specHash`. Check out `step-2-no-store` at `333a04029baf78e57887719b79052599c3bc53f8`. Run `node --test server.test.mjs` and confirm `1 pass / 1 todo`, exit code `0`, and both `Retry-After` and `Cache-Control: no-store` on the tested `429` responses. Submit AC-1 with the new hash, the new commit SHA, the observed passing test case, and its summary. Refresh to see **VERIFIED** bound to `333a040` and AC-2 still `PENDING`. Replay the new receipt unchanged and compare `proof`, `evidence`, `updatedAt`, and the complete record.
7. Use `submit-ac-verification` for all proof write-backs in this walkthrough. If you also try `sync-dev-progress` for a progress summary, omit `completedAcIds` and set `postComment: false`.

#### Try With Your Own Issue & AC

Write a custom AC on any Jira issue you can access. Use `get-issue-dev-pack` to read its ID and current spec hash, run an existing test in your own repository, then submit the observed result with `submit-ac-verification`. [Detailed walkthrough and receipt examples](docs/demo-evidence.md)

#### Optional In-Repo Self-Check

Run `node --test tests/demo-readiness.test.cjs` in the SpecBridge repository to check readiness scoring locally.

#### Optional Rovo Agent

Rovo requires a site with Rovo enabled. In **Ask Rovo**, choose **SpecBridge Delivery Architect** to propose testable criteria, then use **Refresh** in the panel. The agent path was checked in an earlier development sandbox and in local tests. End-to-end verification on a Rovo-enabled Production `2.2.0` site remains unperformed. If **Ask Rovo** is absent, or you only need the core acceptance path, skip this optional step. The Jira panel and external MCP paths passed the Production clean-site walkthrough. [Agent prompts and actions](docs/agent-prompts.md)

## Architecture

| Layer | Responsibility |
| --- | --- |
| Jira UI Kit | Displays issue-scoped criteria, verification status and proof, the refined specification, and the development timeline. |
| Forge MCP and optional Rovo | Production MCP exposes the five actions listed above. The optional agent uses shared issue actions to refine requirements and summarize progress. |
| Forge TypeScript and KVS | Jira REST authorizes the caller. Forge KVS stores per-issue records and uses revision-guarded conditional writes. Normalized text keys prevent duplicate AC creation. |

Test execution happens in the developer's local repository. SpecBridge records what the client reports and checks the receipt against the current AC. `todo` and `skipped` preserve the existing verification status. Manual checkbox completion, legacy `done: true` without structured proof, and completions sent via `toggle-ac-status` or `sync-dev-progress` count as `MANUAL` and stay out of the verified count.

## Release, Security & Local Verification

| Repository and baseline | Tag | Commit SHA |
| --- | --- | --- |
| SpecBridge v2.2.0 (Forge Production) | `v2.2.0-prod` | `dd7d37363f360653f637b62e6535d1852d747832` |
| SpecBridge v2.1.0 (previous Forge Production) | `v2.1.0-prod` | `b6db560357e7e311cc9d8284f97ca0d27b9a2af4` |
| Public rate limiter demo, initial spec | `step-1-initial` | `a106105b1457ab1db9101f38c7f4acdd4c1d8a8c` |
| Public rate limiter demo, `no-store` follow-up | `step-2-no-store` | `333a04029baf78e57887719b79052599c3bc53f8` |

The version in the frozen `package.json` identifies the npm package. Forge assigns and reports its Production deployment version separately. On `main`, commits after the `v2.2.0-prod` freeze are documentation-only. Verify the tag targets and frozen paths with the following commands.

```sh
git rev-parse "v2.2.0-prod^{commit}" "v2.1.0-prod^{commit}"
git diff --name-only v2.2.0-prod..HEAD
git diff v2.2.0-prod..HEAD -- src manifest.yml skill.md
```

External MCP follows the authorizing caller's Jira issue permissions. In Production `2.2.0` clean-site testing, a member without access to `SAO-1` received MCP transport HTTP `200` for both `get-issue-dev-pack` and `submit-ac-verification`. Both application payloads contained `ok: false`, `NOT_FOUND`, and `Jira could not read the issue (HTTP 404).`, with no `data` field. The local permission regression counted zero KVS calls on this denial path. Jira's native comment permissions apply to summary comments.

Run these checks from the SpecBridge repository. The frozen baseline passed all 12 tests and the three static checks.

```sh
npm test
npm run typecheck
npm run lint
forge lint --non-interactive
```

## Documentation

- [MCP connection and tool inputs](skill.md)
- [Public rate limiter walkthrough](docs/demo-evidence.md)
- [Rovo Agent prompts and Forge action reference](docs/agent-prompts.md)
- [Privacy and data flows](PRIVACY.md)
- [MIT License](LICENSE)
- [Questions and support](https://github.com/1690585071qwq-cmyk/specbridge/issues)
