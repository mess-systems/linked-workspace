# Design

## Context

In the 2026-12-06 agent run a schema-valid node with `height: 56` and properties was drawn without its title, so the model looked like empty boxes and nothing warned. The agent also computed 34 positions by hand. LW-FR-RND-010 keeps text inside a node; this change makes sure the title wins when space is short, reports bad layouts, and offers placement help.

## Goals / Non-Goals

**Goals:**

- The renderer always draws the title of a node. When space is short the property line is dropped first; the title is truncated as in LW-FR-RND-010 and never removed.
- Layout validation reports a node too small for its title (`TITLE_CLIPPED`), overlapping nodes (`NODE_OVERLAP`), a node outside its container (`OUTSIDE_CONTAINER`) and a node outside the view bounds where the view has bounds (`OUTSIDE_VIEW`).
- `canvas_act` returns these warnings per operation and for the preview. Warnings do not block a proposal.
- The `place` operation accepts a strategy (`below`, `right`, `inside`, `row`, `grid`) relative to an anchor, as well as `x` and `y`.
- An `auto_layout` operation arranges the nodes of a view (or of one container) and respects containers.

**Non-Goals:**

- Moving text to DOM or SVG; a new layout engine beyond what the layout command of LW-FR-EDT-007 already uses; the type catalog default sizes (lw-chg-015 adds them later; until then the current editor defaults apply).

## Decisions

- Title first: in `packages/arch-render/src/editor/nodes.ts` the property line is reserved only if the title line, the paddings and the property line all fit. Otherwise the property line is not drawn. The same rule applies in the headless PNG renderer (one pipeline, LW-FR-RND-001).
- One validator, `validateLayout(project, viewId)`, shared by the editor, `canvas_act` and the export path. It returns `[{code, ref, message}]`. `TITLE_CLIPPED` uses the same measurement as the renderer at zoom 100 percent.
- `place` strategies: `{strategy, anchor, gap?}` with default gap 40 px; `inside` uses the anchor as parent container with a padding of 24 px and places the node at the first free slot in reading order; `row` and `grid` take a list of refs and lay them out from the anchor with the same gap. A strategy never overlaps an existing node of the view; if it cannot avoid an overlap it places the node and returns `NODE_OVERLAP`.
- `auto_layout` reuses the existing layout command (LW-FR-EDT-007) and runs it per container, inner containers first, then resizes containers to fit their children with the same padding.
- Warnings go into the `results` entry of the operation that caused them and into a `warnings` list next to the preview. Update `schemas/mcp/` accordingly.

## Risks / Trade-offs

- Scope creep into neighbouring changes of the same epic. Keep to the scenarios; put anything else in the report as a follow-up.

## Figma

- No new frame.

## Requirements

- LW-FR-RND-011

## Open Questions

None. If implementation needs a decision that is not here, record it in `DECISIONS-NIGHT.md` and in the report.
