# Proposal

## Why

An agent asked to create a model has no compliant path: the 2026-12-06 run used a direct whole-document `PUT`. A whole model (98 operations for the WordPress fixture, more for a real landing zone) cannot be proposed atomically under the 200-operation cap and one base revision.

## What Changes

- `model_create` MCP tool: input `{name, templateId? | archjson, reason, source, confidence?}`; output a proposal, never a model.
- Import proposal: a whole `.archjson` document as one proposal against one base revision, with a diff summary and a preview, not limited by the operation cap; bounded by a size limit.
- The review panel shows both kinds as in LW-UI-024: title "New model: <name>" or "Import: whole model" and a summary of added, changed and removed elements, relations and views.
- Template instantiate over HTTP by an `agent` principal becomes a `model_create` proposal.

Out of scope: Partial accept (lw-chg-009); per-element diff view beyond counts; collectors.

Depends on (must be on `main` before this change starts): `lw-chg-010-stable-ids-structured-errors`, `lw-chg-012-one-write-path`, `lw-chg-013-mcp-lifecycle-and-full-snapshot`.

## Capabilities

### New Capabilities

- `new-model-proposal`: see `specs/new-model-proposal/spec.md`.
- `import-proposal`: see `specs/import-proposal/spec.md`.

### Modified Capabilities

## Impact

See `design.md` and `tasks.md`.

## Traceability

- Status: approved
- Requirements: LW-FR-AGT-018, LW-FR-AGT-021
- Design: LW-UI-024
- Milestone: v0.2.0
- Issues: #27, #31
- Approval: approved by the maintainer under his standing permission of 2026-12-06 (chat, for mess-systems/linked-workspace on that day). Merging this pull request records it. No Figma Dev Mode status was set for this change.
