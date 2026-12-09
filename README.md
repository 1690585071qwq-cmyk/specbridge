# SpecBridge

**A Jira-to-IDE delivery loop built for Codegeist 2026.**

SpecBridge keeps acceptance criteria and implementation progress on the Jira work item. Reviewers can see what was agreed, what has been verified, and what still needs attention without leaving Jira.

## What you can try

- **Jira UI Kit panel.** Add and verify acceptance criteria, review the delivery readiness score and development timeline, and post a progress summary to the issue.
- **Rovo Agent.** Ask the **SpecBridge Delivery Architect** to turn a Jira issue into a clear user story and testable acceptance criteria. Review the proposed write before it saves to the panel.
- **External MCP.** Pull the delivery pack from an IDE client and sync progress, changed files, risks, and verified criteria back to Jira. The panel labels updates by source so reviewers can distinguish UI, Rovo Agent, and IDE MCP activity.

## Quick install

[Install SpecBridge for Jira (Production)](https://developer.atlassian.com/console/install/5e64de8e-198c-47ce-b2c9-cc59f247cc2a?signature=AYABeDzYh%2F9%2BLK3%2F%2F4ZEGI5FhI4AAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucB8xjoJ3OS1%2FL3xKhQiDJtMAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDOlNbfaTqs7fTn5UngIBEIA7FMhWL9NjeCuAwWX0RS79ozCIRe9Kh2uMl9CKO7d6EYZVHauwwuz7fHPzjItbIHJD2gVpwZH5szI3hN0AB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHSoFzRT2lXu8gksx1fGz4CAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMyCnwGEeyz2RVyfO9AgEQgDtf92k4SYPDFNeVKlzvr3qx6WuLR%2BPRlXpyqOsr8PnEr7jKLvPjmrrRX7HLrOFLo0KG0Znb%2F9vGshNFHwAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAZYdX44icBuGCwtW%2Bb7%2FD9QAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAyPWi66TyD8QMdfp4UCARCAOznLikRzBe5jbnHBpNW2%2B8WZDQUfzfl2uiYOgarF9G4yoLOL%2Bf2VKFjaYrIrN4JaunQ5mDwz85zo7O8bAgAAAAAMAAAQAAAAAAAAAAAAAAAAAAgUqJtC%2BfZSIvo1AcVnij%2F%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADKXxMEdMECLUImPQRCbZq1sNU1Z%2BIBaeWo%2BK4JN59HQi33qm%2FFQoe192EPs8FuMZuV%2BSMkeet5OJO8AFBOjgthWa7s%3D&product=jira)

1. Sign in as a Jira site admin, choose a test site, and install the app.
2. Open a Jira work item, choose **SpecBridge** from the issue's app actions, and add an acceptance criterion in the panel.
3. Open **Ask Rovo** on that issue, select **SpecBridge Delivery Architect**, and ask it to generate three testable acceptance criteria. Review and confirm the proposed update, then select **Refresh** in the issue panel.
4. To try the IDE loop, enable **Expose tools to MCP-compatible apps** for SpecBridge in the site's **Connected apps** settings. Connect an external MCP client using [the setup guide](skill.md#1-quick-setup-specbridge-forge-mcp), pull the issue with `get-issue-dev-pack`, then report progress with `sync-dev-progress`. Select **Refresh** in Jira to see the new timeline entry and any criteria you marked complete.

## Architecture

| Layer | Responsibility |
| --- | --- |
| Jira UI Kit | A native issue panel for requirements, acceptance criteria, readiness, and progress. |
| Rovo Agent and Forge MCP | Both surfaces expose the same four Forge actions for reading specs, updating criteria, and syncing development work. |
| Forge TypeScript backend | Panel resolvers and Forge actions share Jira REST access, readiness scoring, and issue-level storage in Forge KVS. |

## Documentation

- [MCP client setup, tool inputs, and the delivery workflow](skill.md)
- [Rovo Agent prompts and Forge action reference](docs/agent-prompts.md)
- [Questions and support](https://github.com/1690585071qwq-cmyk/specbridge/issues)
