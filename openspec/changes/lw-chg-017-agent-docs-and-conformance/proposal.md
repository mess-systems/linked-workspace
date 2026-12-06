# Proposal

## Why

The 2026-12-06 run needed source reading for things a page should state: the preview is throwaway, the built-in Agent is off, how to connect at revision 2026-07-28, and what a full workflow looks like. Nothing proves in CI that the agent-facing surface still renders a known model.

## What Changes

- `docs/agents.md`: recipes for connect (HTTP and stdio), list and read, validate, act, review, create a model, verify with a rendered PNG, error codes.
- README MCP section: the preview data directory is throwaway, and how to keep a workspace.
- With `llm: off`, the Agent button opens the not-configured state (LW-UI-005) that says which settings to provide and links to the docs.
- `render_png` MCP tool for one view.
- Conformance fixture: a golden `.archjson` and a golden PNG rendered in CI with a diff threshold.
- `--json` output for `validate:archjson`, `render:fixture` and `export:*`.

Out of scope: A new docs site; translations of `docs/agents.md` (the repository is English-only). The proposal count badge already shipped in lw-chg-004.

Depends on (must be on `main` before this change starts): `lw-chg-013-mcp-lifecycle-and-full-snapshot`, `lw-chg-014-new-model-and-import-proposals`.

## Capabilities

### New Capabilities

- `agent-docs`: see `specs/agent-docs/spec.md`.

### Modified Capabilities

## Impact

See `design.md` and `tasks.md`.

## Traceability

- Status: approved
- Requirements: LW-FR-AGT-005, LW-FR-AGT-001, LW-FR-AGT-017
- Design: LW-UI-005
- Milestone: v0.2.0
- Issues: #33
- Approval: approved by the maintainer under his standing permission of 2026-12-06 (chat, for mess-systems/linked-workspace on that day). Merging this pull request records it. No Figma Dev Mode status was set for this change.
