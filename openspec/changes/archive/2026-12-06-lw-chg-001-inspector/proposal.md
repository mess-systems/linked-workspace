# Proposal

## Why

The editor edits nodes and edges through popovers, but not every inspector field is available (coverage of LW-FR-EDT-006: partial). The design for multi-edit and the single-object inspector already exists in Figma as LW-UI-004. This change brings the inspector to the requirement and is the first pilot of the requirement, design, change, issue and release flow.

## What Changes

- A single inspector in the right dock edits name, description, documentation, type, labels and properties of the selected element or relation.
- With several objects selected, the dock shows the shared panel from LW-UI-004 ("3 selected", mixed values shown as such).
- The inspector rejects a type that is not in the active catalog.

## Capabilities

### New Capabilities

- `editor-inspector`: editing element and relation attributes in the right dock, for one or several selected objects.

### Modified Capabilities

## Impact

- Client UI of the workspace app (inspector dock, selection state). No change to the `.archjson` schema.
- e2e coverage for single and multi-edit.

## Traceability

- Status: done
- Requirements: LW-FR-EDT-006
- Design: LW-UI-004
- Milestone: v0.2.0
- Issues: #6
- Done: implemented in PR #47 (merged).
