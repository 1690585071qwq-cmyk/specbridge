# SpecBridge for Codegeist 2026

SpecBridge links Jira acceptance criteria to real test results from an IDE. Developers run tests locally and submit a short result and commit SHA to the original acceptance criterion (AC). Reviewers can trace the evidence to that criterion and see what remains unverified. Resubmitting the same evidence leaves the history intact, and rerunning Rovo with the same criteria preserves their completion state and evidence.

## What you can try

- **Jira UI Kit panel.** Add and verify acceptance criteria, review the delivery readiness score and development timeline, and post a progress summary to the issue.
- **Rovo Agent.** On a site with Rovo enabled, ask **SpecBridge Delivery Architect** to turn a Jira work item into a user story and propose testable criteria after reading what is already on the issue.
- **External MCP.** Pull a Jira delivery pack from an IDE and send structured progress and per-criterion test evidence back to the issue. SpecBridge records the evidence and its source. Tests run in your local environment.

## Quickstart

### Part A: In-Jira Experience

[Install SpecBridge for Jira (Production)](https://developer.atlassian.com/console/install/5e64de8e-198c-47ce-b2c9-cc59f247cc2a?signature=AYABeI8EBvwt70lxdM93qNJ1yMEAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBWNmez5L8U8rmL7w86p5TTgAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDEniqH5vstcbzfySqwIBEIA7Vm1eCBAXo34zwuvKEBWHytJwUzTjcAdag17mRATdlgJ%2BCHCEJWCgWoQeTTocU6dIp322bTDNTBR%2F%2FIsAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgH0XMVuj%2FC9QNGmmol%2FXGJ%2FAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQM3OFc668RSeIh9FdmAgEQgDtP3wAbKf%2FrvxLAJlMQ7Dnawz9GFGviPd6Sqx6%2BJLXSbxUUx9iagaIBH2T7yifthTdZS%2FTsAv6BTN7ByAAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAXh802PEvKPfzbwf1dq%2BycgAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAw7LzOwluuwV%2BEvPEMCARCAOxNrnANYjS%2Bvnl39PLy1zYS8lvs8%2FTbX6nT8KamVl0VGjagXcaY1jKh8%2FSoY6n32cBNWMHJ9K3dflUyUAgAAAAAMAAAQAAAAAAAAAAAAAAAAADzRTa468NbivdwpL5B6ArP%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADKFrKEJQoesSQec8eBwOJeh6Px5sQa2ebnMEIyKQshRTIww0PgjWwzrSeoCcGzjrwghn8b5ESjOIWHKSQhZpUegyVg%3D&product=jira)

1. Have a Jira site administrator install SpecBridge using the Production link. The Jira panel works on Jira Cloud, including Jira Free, with external MCP access off.
2. Open a Jira work item and select **specbridge** (all lowercase) from the app menu beside the issue title. Add an acceptance criterion in the panel. If the first open stalls on the Forge loading skeleton, reload the entire issue page once.
3. Rovo is optional. On a site with Rovo enabled, open **Ask Rovo**, select **SpecBridge Delivery Architect**, and ask it to propose testable acceptance criteria. Select **Refresh** in the panel to review the saved criteria. If **Ask Rovo** is missing on your Jira Free site, skip this step and manage criteria manually in the panel or through [external MCP](#part-b-external-mcp-workflow).

To check the installed version, a site administrator can open **Atlassian Administration → Apps → Sites → your site → Connected apps → specbridge → Details → Vendor details**.

### Part B: External MCP Workflow

1. A site administrator must turn on **Expose tools to MCP-compatible apps** for **specbridge** under **Atlassian Administration → Apps → Sites → your site → Connected apps**. If opening the app directly from the list lands on a URL with `?product=jira` and stalls with `ApolloError`, return to the list and use the **(i)** information icon → **Manage connections** → **Details**. On that URL, which omits `?product=jira`, scroll to **TOOLS** at the bottom and turn on the switch.
2. Configure your client for Streamable HTTP using the values below. In the OAuth flow, choose the Jira site where the app is installed and sign in as the user whose Jira permissions the client should use. If the handshake fails with `ECONNRESET`, reconnect the client and retry the handshake. [MCP client setup](skill.md#part-b-external-mcp-workflow)
3. Use `get-issue-dev-pack` to read the criterion IDs. Run the relevant test locally, then use `toggle-ac-status` to send the passing result and commit SHA to the matching AC. Leave untested criteria open. Select **Refresh** in the Jira panel to review the evidence and its source. [Real test evidence demo](docs/demo-evidence.md)

| Connection setting | Production value |
| --- | --- |
| MCP server endpoint | `https://mcp.atlassian.com/forge/5e64de8e-198c-47ce-b2c9-cc59f247cc2a` |
| Forge app ID | `5e64de8e-198c-47ce-b2c9-cc59f247cc2a` |
| OAuth scopes for the tested custom client | `read:me`, `read:account`, `read:jira-work`, `write:jira-work`, `offline_access` |

The custom client used in acceptance testing required `offline_access` in its initial OAuth request. Clients with built-in OAuth may select scopes automatically.

MCP calls run with the authorizing user's Jira permissions. In our restricted-issue test, both reads and writes returned Jira HTTP `404` (`NOT_FOUND`) before SpecBridge accessed its storage.

## Architecture

| Layer | Responsibility |
| --- | --- |
| Jira UI Kit | The issue panel shows the refined specification, acceptance criteria, evidence, readiness, and development timeline. |
| Rovo Agent and Forge MCP | Four shared actions read delivery packs, refine specs, record progress, and update the evidence on a specific AC. |
| Forge TypeScript backend | Panel and action handlers share Jira REST access, readiness scoring, and per-issue KVS storage. A conditional transaction protects concurrent writes, and a normalized text key prevents duplicate AC creation. |

## Documentation

- [MCP client setup, tool inputs, and the delivery workflow](skill.md)
- [Rovo Agent prompts and Forge action reference](docs/agent-prompts.md)
- [Privacy and data flows](PRIVACY.md)
- [MIT License](LICENSE)
- [Questions and support](https://github.com/1690585071qwq-cmyk/specbridge/issues)
