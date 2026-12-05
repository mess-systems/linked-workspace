# MCP tool schemas

Input and output schemas of the two canvas tools exposed by the MCP server
(change `lw-chg-004-mcp-canvas-snapshot-act`, MCP specification revision
2026-07-28):

- [`canvas-snapshot.json`](canvas-snapshot.json) — output of `canvas_snapshot`.
- [`canvas-act.json`](canvas-act.json) — input of `canvas_act`.
- [`canvas-act-output.json`](canvas-act-output.json) — output of `canvas_act`
  (proposal id, one result per operation, the preview of the model after the
  proposal, conflicts).

The schemas are validated by `apps/workspace/src/workspace/mcp-schemas.test.ts`,
which runs fixture outputs through the MCP SDK's JSON Schema validator.
