# Proposal

## Why

Over MCP an agent can only snapshot a model id it already knows and act. `canvas_snapshot` drops relation labels and properties, element tags and documentation, and view containers, so an agent cannot read back what it wrote. There is no way to list models, read one, check a proposal or validate without creating a proposal.

## What Changes

- `canvas_snapshot` returns the full model body for the view, gated by `include`; the default for an agent is the full snapshot.
- A round-trip utility and test: snapshot, reconstruct `.archjson`, snapshot again.
- New tools: `list_models`, `get_model`, `proposal_list`, `proposal_get`, `validate_operations`. `canvas_act` gains `dryRun`.
- `initialize` returns `instructions` with the workspace, the model list and the propose-then-review workflow.

Out of scope: Idempotency keys and events (lw-chg-016); `model_create` and import proposals (lw-chg-014); `render_png` (lw-chg-017).

Depends on (must be on `main` before this change starts): `lw-chg-010-stable-ids-structured-errors`.

## Capabilities

### New Capabilities

- `mcp-lifecycle`: see `specs/mcp-lifecycle/spec.md`.

### Modified Capabilities

## Impact

See `design.md` and `tasks.md`.

## Traceability

- Status: done
- Requirements: LW-FR-AGT-016, LW-FR-AGT-017
- Design: none
- Milestone: v0.2.0
- Issues: #25, #26
- Approval: approved by the maintainer under his standing permission of 2026-12-06 (chat, for mess-systems/linked-workspace on that day). Merging this pull request records it. No Figma Dev Mode status was set for this change.
- Done: implemented in PR #54 (merged).
