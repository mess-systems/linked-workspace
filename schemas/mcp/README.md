# MCP tool schemas

Input and output schemas of the canvas MCP tools (MCP specification revision
2026-07-28), including the lw-chg-013 lifecycle fields:

- [`canvas-snapshot.json`](canvas-snapshot.json): output of `canvas_snapshot`
  (full model body gated by `include`, plus view metadata).
- [`canvas-act.json`](canvas-act.json): input of `canvas_act` (includes optional
  `dryRun`).
- [`canvas-act-output.json`](canvas-act-output.json): output of `canvas_act`
  (proposal id when created, or `dryRun` preview without a proposal).
- [`render-png.json`](render-png.json) / [`render-png-output.json`](render-png-output.json):
  input / structured output of `render_png` (lw-chg-017); the PNG is the image
  content item of the tool result.
- [`describe-type.json`](describe-type.json) / [`describe-type-output.json`](describe-type-output.json):
  input and output of `describe_type` (lw-chg-015 self-describing catalog).

Lifecycle tools (`list_models`, `get_model`, `proposal_list`, `proposal_get`,
`validate_operations`) use the same error shape as other MCP tools; their
inputs are described in the tool descriptors returned by `tools/list`.

The schemas are validated by `apps/workspace/src/workspace/mcp-schemas.test.ts`,
which runs fixture outputs through the MCP SDK's JSON Schema validator.
