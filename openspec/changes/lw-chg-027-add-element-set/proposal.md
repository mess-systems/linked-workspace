# lw-chg-027: add_element honors the set contract (properties survive accept)

## Why

Live MCP demo on 2026-12-11: `canvas_act` with `add_element` + `set: {properties: {...}}` created a
proposal whose operations carried the properties, but the accepted model element had NO
properties - the apply path for `add_element` ignored `set` entirely (only `description` was
copied). Vendor icons (lw-chg-020) resolve from element properties, so agent-created elements
could never show pack icons. `update_element` honored `set` correctly; the two operations had
divergent contracts while the MCP schema advertises `set` for both.

## What

- `add_element` apply merges `set` (name/description/documentation/tags/properties) exactly like
  `update_element`.
- `add_element` validation uses the same shared set-contract validator as `update_element`
  (whitelisted keys, non-empty name, registered property vocabularies).
- Properties are nested under `set.properties` (documented in docs/agents.md recipes).
- No change to icon resolution itself: it reads `properties.provider` + `properties.kind`
  (or element type); `cloud.kind` remains the Rego graph vocabulary, distinct from icon `kind`.

## Impact

- apps/workspace/src/workspace/canvas-ops.ts (shared validateElementSet + apply merge),
  docs/agents.md recipe note, unit tests. No server API or schema change.

## Traceability

- Requirements: LW-FR-AGT-005, LW-FR-AGT-020.
- Issues: #101
- Design: none.
- Milestone: v0.3.0 (target).
- Status: approved
- Approval: approved by Pavel in chat on 2026-12-11 («Можешь сам подключиться по mcp и сделать
  это?» plus standing «делай всё сам»); implementation Qwen, self-review with fresh-clone gates.

## Out of scope

Icon pack content (adding aws entries is pack data, separate data-only change), Rego vocabulary
alignment (cloud.kind vs kind) - tracked as a follow-up question for the maintainer.
