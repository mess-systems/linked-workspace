# Design

## Context

`lw-chg-004-mcp-canvas-snapshot-act` stores MCP proposals as files, shows them in a review panel, and lets a person accept all or reject. Partial accept was part of the first draft and was moved here on 2026-12-05. It depends on that change and on the same frame LW-UI-022.

## Goals / Non-Goals

**Goals:**

- A person can accept some operations of a pending proposal and leave the rest unapplied.
- The saved model always passes the schema.

**Non-Goals:**

- Changing the MCP tools. Collectors. The MCP App.

## Decisions

- The reviewer selects operations. An operation that refers to a `tempId` of an unselected operation cannot be selected; the panel shows why.
- Apply uses the same REV-002 path as accept all, with only the selected operations, then re-validates. On success the proposal becomes `partially-accepted`.
- The audit log records the agent that proposed and the person who accepted (LW-FR-AUD-002).
- This change may extend LW-UI-022; it does not add a new frame. Ready for dev of the extended controls follows the same rule: the maintainer sets it after an explicit yes.

## Risks / Trade-offs

- If `lw-chg-004` ships a panel without room for checkboxes, this change has to adjust the layout. The 004 design already notes that the frame may leave room.

## Figma

- LW-UI-022 Proposal review panel: https://www.figma.com/design/OEoN3K4GnszuNu7rSHqQ6N/linked-workspace-editor-UI (node not yet; status exploring in `docs/design/index.yaml`). Partial-accept controls are part of this frame or of a later revision of it. Ready for dev only after the maintainer's explicit yes for those controls.

## Requirements

- LW-FR-REV-007 (Must, v0.2): accept selected operations of an MCP proposal

## Open Questions

None.
