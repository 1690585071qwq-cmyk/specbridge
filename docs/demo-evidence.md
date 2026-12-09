# Replay real test evidence into Jira

This demo runs one local readiness test against the production scoring code. The script prints the actual test output and emits a single MCP write payload only after the test passes on a clean commit. Your connected MCP client sends that payload.

1. On a test Jira site with the external MCP workflow enabled, create a fresh work item. In the SpecBridge panel, add these two acceptance criteria and leave both unchecked.

   - With a refined summary and a description of at least 30 characters, readiness is 88 when one of two criteria is complete and the latest sync has no open risks.
   - The readiness score excludes the risk-free sync bonus when the latest sync lists an open risk.

2. In your connected client, call `get-issue-dev-pack` with that work item's key. Copy the inner SpecBridge JSON object with `ok` and `data` fields. Find the exact ID of the first criterion in `data.record.acceptanceCriteria`.
3. In a clean checkout with Node.js 24 and Git, feed that JSON to the demo script. For example, in PowerShell, put the copied JSON into the here-string below, then replace the example issue key and AC ID with the values from the read.

   ```powershell
   $specBridgeDevPack = @'
   <paste the SpecBridge JSON response here>
   '@
   $specBridgeDevPack | npm run --silent demo:evidence -- DEMO-123 AC-1
   ```

   The terminal shows the Node test result. When it passes, copy the JSON arguments printed to standard output. They identify the exact issue and AC and include the command, result summary, and full Git commit SHA. If the command fails, stop before calling a write tool.

4. Pass those arguments to `toggle-ac-status` in the MCP client. Use the advertised tool name for the selected Forge environment. Refresh the SpecBridge panel and check that the tested AC is complete with its **IDE MCP** evidence, and the second AC is still unchecked.
5. For the replay, pull a fresh dev pack, run the same command at the same commit, and send the same arguments. Refresh Jira and verify that the original AC keeps its ID, state, and evidence without an extra copy. Leave the second AC unchecked because this command exercises only the first behavior.

[External MCP setup and tool reference](../skill.md)
