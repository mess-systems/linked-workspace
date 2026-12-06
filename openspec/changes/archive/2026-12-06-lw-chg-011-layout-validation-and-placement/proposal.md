# Proposal

## Why

In the 2026-12-06 agent run a schema-valid node with `height: 56` and properties was drawn without its title, so the model looked like empty boxes and nothing warned. The agent also computed 34 positions by hand. LW-FR-RND-010 keeps text inside a node; this change makes sure the title wins when space is short, reports bad layouts, and offers placement help.

## What Changes

- The renderer always draws the title of a node. When space is short the property line is dropped first; the title is truncated as in LW-FR-RND-010 and never removed.
- Layout validation reports a node too small for its title (`TITLE_CLIPPED`), overlapping nodes (`NODE_OVERLAP`), a node outside its container (`OUTSIDE_CONTAINER`) and a node outside the view bounds where the view has bounds (`OUTSIDE_VIEW`).
- `canvas_act` returns these warnings per operation and for the preview. Warnings do not block a proposal.
- The `place` operation accepts a strategy (`below`, `right`, `inside`, `row`, `grid`) relative to an anchor, as well as `x` and `y`.
- An `auto_layout` operation arranges the nodes of a view (or of one container) and respects containers.

Out of scope: Moving text to DOM or SVG; a new layout engine beyond what the layout command of LW-FR-EDT-007 already uses; the type catalog default sizes (lw-chg-015 adds them later; until then the current editor defaults apply).

Depends on (must be on `main` before this change starts): none.

## Capabilities

### New Capabilities

- `layout-validation`: see `specs/layout-validation/spec.md`.

### Modified Capabilities

## Impact

See `design.md` and `tasks.md`.

## Traceability

- Status: done
- Requirements: LW-FR-RND-011
- Design: none
- Milestone: v0.2.0
- Issues: #30
- Approval: approved by the maintainer under his standing permission of 2026-12-06 (chat, for mess-systems/linked-workspace on that day). Merging this pull request records it. No Figma Dev Mode status was set for this change.
- Done: implemented in PR #51 (merged).
