# Proposal

## Why

An agent polls to learn that a proposal was decided or a model changed. A retry after a timeout can create a duplicate proposal.

## What Changes

- Server-sent events on the existing event channel: `models.changed` (id, revision, source), `proposal.decided` (proposalId, status, by), `model.created`.
- Stable event ids and `Last-Event-ID` replay for a short window.
- `idempotencyKey` on `canvas_act` (and on `model_create` and `canvas_import` when lw-chg-014 is on main).

Out of scope: WebSocket events for agents; push to MCP clients through MCP notifications.

Depends on (must be on `main` before this change starts): `lw-chg-012-one-write-path`, `lw-chg-013-mcp-lifecycle-and-full-snapshot`.

## Capabilities

### New Capabilities

- `agent-events`: see `specs/agent-events/spec.md`.

### Modified Capabilities

## Impact

See `design.md` and `tasks.md`.

## Traceability

- Status: approved
- Requirements: LW-FR-AGT-017
- Design: none
- Milestone: v0.2.0
- Issues: #32
- Approval: approved by the maintainer under his standing permission of 2026-12-06 (chat, for mess-systems/linked-workspace on that day). Merging this pull request records it. No Figma Dev Mode status was set for this change.
