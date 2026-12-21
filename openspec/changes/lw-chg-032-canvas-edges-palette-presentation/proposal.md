# Proposal: lw-chg-032-canvas-edges-palette-presentation

## Why

Maintainer feedback of 2026-12-21 on the canvas, edges, templates and palette, plus one architecture requirement: the way a model looks must be changeable without changing the model.

Eight reports, each with a root cause in the current codebase:

| # | Report | Root cause |
|---|---|---|
| 1 | Curve edges have no use and must go | Whole quadratic-bezier path kind plus Curve/Elbow control exists |
| 2 | Bent connectors cannot be made straight again | No Straight style exists; Auto only returns to Elbow or Curve |
| 3 | Two elements cannot be connected by hand | Connect (C) has no mouse-up branch, a click-outside race, and a wrong preview origin |
| 4 | Edit an arrow label by double clicking the label | No inline editor exists and the label rectangle is never stored |
| 5 | Several arrows into or out of one element merge | All edges use the middle of a side; the elbow is a fixed Z with no obstacle check |
| 6 | "New from template" text is hidden behind the canvas | Sidebar clips the dropdown; templates should be a search-like interface |
| 7 | Two bugs in the Ctrl+K palette | Duplicate group headers; keycaps deleted by i18n |
| 8 | Presentation must be a swappable layer | Presentation vocabulary leaks into the model and behaviour code |

**Before / after.** Before: Curve is the default edge style, Connect never creates a relation, edges merge and cross boxes, labels cannot be edited in place, templates hide in a clipped menu, the palette has duplicate headers and no keycaps, and presentation fields travel with the model. After: Elbow (default) and Straight only; Connect creates a relation and opens the label editor; edges are routed around boxes with separate ports; the label is edited in place; templates are chosen through Ctrl+K; the palette is clean; a presentation profile can be swapped without a single semantic byte changing.

## What Changes

This change delivers seven areas of work, ordered as phases P0 through P9 in `tasks.md`:

1. **Edge styles (P4):** Remove Curve (`curved`, quadratic bezier) completely. Keep Elbow (`orthogonal`, now the default) and add Straight (`straight`). A `.archjson` file containing `curved` fails validation cleanly with an error naming the allowed values. No legacy alias, no fallback, no silent rewrite (ADR-006).

2. **One-click reset of manual edge bends (P6):** Replace the Auto and Edit path text buttons with icon buttons: Straighten (clear waypoints, set style to straight), Elbow (clear waypoints, style elbow), and Edit path. Make bending explicit: a drag on an unselected edge selects it without bending. Double click on a waypoint removes it. Escape during a waypoint drag cancels.

3. **Connect (C) creates relations (P3):** Fix the mouse-up branch, the click-outside race, and the preview origin. On completing a connection, create the relation immediately with the last used relation type and focus the inline edge label editor. Remove the four-field connect dialog from this flow.

4. **Edit an edge label in place (P5):** Extract the label rectangle into a pure function. Double click on a label opens an inline editor at that rectangle. Enter or blur saves; Escape cancels; an empty value removes the label. The same editor opens programmatically after Connect.

5. **Command palette (P1, P2):** Fix duplicate group headers by grouping filtered commands by `GROUP_ORDER`. Preserve `<kbd>` keycaps while translating. Move template browsing and creation into the Ctrl+K palette as a searchable step. Remove the Models three-dot menu button and its dropdown completely.

6. **Obstacle-avoiding routing (P8):** A pure router in `packages/arch-render` behind an `EdgeRouter` strategy interface. Port spreading for edges sharing a node side. Orthogonal grid search with obstacle clearance, endpoint stub, bend penalty, and separation from already routed segments. Collision-free label placement. Rounded corners as a drawing detail only.

7. **Presentation profile (P0, P7, P9; ADR-022):** Split the architecture into layers: L0 Model (semantic), L1 View layout (geometry), L2 Presentation profile (named, swappable style rules), L3 Renderer and router (receives resolved presentation). Move presentation vocabulary out of `arch-types.ts`. Define `PresentationProfile` schema and resolver. Ship at least two built-in profiles. Split editor state into {model, layout, style}. Enforce boundaries with `scripts/check-boundaries.ts`.

Out of scope: any Figma writes (no frame exists; LW-UI frames are reference only); node title inline editing (the editor introduced here is reusable but node titles are a separate change); changes to the template API endpoints.

Depends on (must be on `main` before this change starts): none.

## Capabilities

### New Capabilities

- `edge-styling`: see `specs/edge-styling/spec.md` — Elbow and Straight edge styles, Curve removal, schema validation.
- `edge-routing`: see `specs/edge-routing/spec.md` — obstacle-avoiding router, port spreading, label placement, reset of manual bends.
- `connect-tool`: see `specs/connect-tool/spec.md` — Connect (C) gesture fixes and immediate relation creation.
- `edge-label-editing`: see `specs/edge-label-editing/spec.md` — inline edge label editor.
- `command-palette`: see `specs/command-palette/spec.md` — palette grouping, keycap preservation, templates in palette.
- `presentation-profile`: see `specs/presentation-profile/spec.md` — presentation layer separation, profile schema, resolver, built-in profiles.

### Modified Capabilities

- `canvas-rendering`: edge drawing changes (Straight style, router integration, label placement).
- `editor-inspector`: edge toolbar changes (Straighten/Elbow/Edit path buttons, inline label editor trigger).

## Impact

See `design.md` and `tasks.md`. Key affected areas:

- `packages/arch-core/src/schema/arch-types.ts` — remove `EDGE_ROUTINGS` curved value, move presentation vocabulary out
- `packages/arch-core/src/schema/arch-project.ts` — viewEdge/viewNode schema changes
- `packages/arch-render/src/editor/` — edge geometry, routing, label rect, renderer inputs
- `packages/arch-collab/src/y-arch-sync.ts` — remove curved branches, routing whitelist
- `apps/workspace/src/client/collab-app.ts` — Connect fixes, toolbar changes, state split (P9)
- `apps/workspace/src/client/ui/command-palette.ts` — grouping fix
- `apps/workspace/src/client/ui/commands.ts` — command ordering
- `apps/workspace/src/client/i18n.ts` — keycap preservation
- `apps/workspace/src/client/shell.ts` — remove templates menu
- `apps/workspace/public/index.html` — remove three-dot menu, fix footer keycaps
- `schemas/archjson/1.json` — tighten edgeRouting enum in place
- `docs/adr/ADR-022-presentation-layer-separation.md` — new ADR
- `scripts/check-boundaries.ts` — new boundary enforcement script

## Traceability

- Status: proposed
- Requirements: LW-FR-MDL-001, LW-FR-MDL-002, LW-FR-MDL-006, LW-FR-MDL-009, LW-FR-RND-001, LW-FR-RND-009, LW-FR-RND-010, LW-FR-RND-011, LW-FR-EDT-002, LW-FR-EDT-003, LW-FR-EDT-004, LW-FR-EDT-005, LW-FR-EDT-006, LW-FR-EDT-007
- ADR: ADR-006 (applied), ADR-016 (applied), ADR-022 (new, draft in this PR)
- Design: none (no Figma frames; LW-UI frames are reference only)
- Milestone: none
- Issues: #120
- Approval: the maintainer's decisions of 2026-12-21 (listed in the issue) are recorded here and must not be reopened. Merging this pull request records the approval of this proposal and of draft ADR-022.
