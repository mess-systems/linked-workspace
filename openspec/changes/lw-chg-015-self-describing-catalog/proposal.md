# Proposal

## Why

The catalog is a list of type names. In the 2026-12-06 run the agent learned property keys such as `cloud.kind` by reading a template, guessed legal relations and computed node sizes by hand.

## What Changes

- Catalog entries carry label, layer, allowed relations with direction, required and optional property keys with allowed values, default node size and one example.
- `describe_type` MCP tool; `canvas_snapshot` returns a compact catalog and points to `describe_type`.
- A property registry validates known vocabularies (`cloud.kind`, `cloud.tier`, `cloud.engine` and the others the templates use).
- Default sizes from the catalog are used by `place` and `auto_layout` (lw-chg-011).

Out of scope: New element types; UI changes beyond using default sizes; translations of catalog labels (labels are English, UI translations stay where they are).

Depends on (must be on `main` before this change starts): `lw-chg-010-stable-ids-structured-errors`, `lw-chg-011-layout-validation-and-placement`.

## Capabilities

### New Capabilities

- `type-catalog`: see `specs/type-catalog/spec.md`.

### Modified Capabilities

## Impact

See `design.md` and `tasks.md`.

## Traceability

- Status: approved
- Requirements: LW-FR-AGT-020
- Design: none
- Milestone: v0.2.0
- Issues: #29
- Approval: approved by the maintainer under his standing permission of 2026-12-06 (chat, for mess-systems/linked-workspace on that day). Merging this pull request records it. No Figma Dev Mode status was set for this change.
