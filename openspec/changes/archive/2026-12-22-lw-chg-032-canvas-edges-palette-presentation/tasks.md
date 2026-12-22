<!-- Close-out note: phases 0-6 were delivered in merged PRs #122 (P0+P1+P2) and #123 (P3+P4+P5+P6) without ticking this file; ticked retroactively at archive time. Task 8.8 intentionally stays unticked: no archify code was ported (ideas reimplemented only), so no NOTICE attribution was required. -->
# Tasks: lw-chg-032-canvas-edges-palette-presentation

Depends on: none. Start only when `origin/main` is at or past `1f09d1e`.

Order: P0, then P1, P2, P4, P5, P3, P6, P7, P8, P9. P3 depends on P5 (the label editor is built first; P3 wires the focus). P8 depends on P4, P5, P6, P7. P9 depends on P7, P8. Each phase is independently reviewable, ends with green `bun` checks and e2e for its own scenarios, and is one or more commits on the same branch. Every phase lists the scenarios it covers; every scenario has an e2e or unit test whose title carries `[lw-chg-032/<AREA>-n]`.

## P0. Invariant tests and golden-render parity harness (ADR-022 step 0)

No behaviour change. Establishes the safety net for all later phases.

- [x] 0.1 Write the fingerprint test: for each fixture in `tools/fixtures/`, serialise elements, relations, and time-layer deltas; assert byte-equality before and after any pure-move refactoring. Test title: `[lw-chg-032/PRESENTATION-1]` (supports AC-47, AC-49).
- [x] 0.2 Set up the golden-render parity harness: render each fixture to PNG with the current code, store as the baseline. The harness SHALL detect any pixel change in later phases that claim to be pure moves. Test title: `[lw-chg-032/PRESENTATION-4]` (supports AC-50).
- [x] 0.3 Write `scripts/check-boundaries.ts`: a script that fails when `packages/arch-core` model modules import from a presentation module, or when behaviour packages write presentation keys. Initially passes (no presentation module exists yet); P7 makes it meaningful. Test title: `[lw-chg-032/PRESENTATION-5]` (supports AC-51).
- [x] 0.4 `bun run verify`, `bun run test:e2e` pass. No golden images change.

## P1. Command palette: group headers and keycaps

Needs: P0.

- [x] 1.1 Fix group headers: group filtered commands by `GROUP_ORDER` (stable inside a group) in `apps/workspace/src/client/ui/command-palette.ts` before rendering. One header per group. Keyboard navigation (`activeIndex`) follows the displayed order. Unit test: `[lw-chg-032/PALETTE-1]`, `[lw-chg-032/PALETTE-2]`, `[lw-chg-032/PALETTE-3]` (supports AC-35, AC-36, AC-37).
- [x] 1.2 Fix keycap preservation: in `apps/workspace/public/index.html`, put `data-i18n` on an inner span that holds only the text, keeping `<kbd>` outside it. Apply to the palette footer (line 451-453) and the three view menu items (Grid, Snap, Map at line 262-264). Unit test that fails when a `[data-i18n]` element has element children: `[lw-chg-032/PALETTE-4]`. E2e check of footer keycaps in en, ru, zh-CN: `[lw-chg-032/PALETTE-4]`, `[lw-chg-032/PALETTE-5]` (supports AC-38, AC-39).
- [x] 1.3 `bun run verify`, `bun run test:e2e` pass.

## P2. Templates in the palette, remove the Models menu

Needs: P1 (same files).

- [x] 2.1 Add a second palette step for templates: searchable list (name + short description), typing filters, Enter creates and opens, Escape goes back one step. Typing a template name in the first step also lists "New from template: <name>" results. Fetch once per open and per language change with one in-flight request. E2e through `forEachViewport`: `[lw-chg-032/TEMPLATE-1]`, `[lw-chg-032/TEMPLATE-2]`, `[lw-chg-032/TEMPLATE-3]`, `[lw-chg-032/TEMPLATE-4]`, `[lw-chg-032/TEMPLATE-5]`, `[lw-chg-032/TEMPLATE-6]` (supports AC-40 to AC-45).
- [x] 2.2 Remove the three-dot menu button and its dropdown from the Models header in `apps/workspace/public/index.html` (lines 126-130), the `menu.models` locale keys, and `refreshTemplatesMenu` in `apps/workspace/src/client/shell.ts` (lines 382-407, 451-453). The header keeps Refresh only. Update `apps/workspace/tests/e2e/template-cloud.spec.ts` and the models-menu case in `i18n-coverage.spec.ts:93`. E2e: `[lw-chg-032/TEMPLATE-7]` (supports AC-46).
- [x] 2.3 Strings in en, ru, zh-CN; `data-testid` on steps and rows. Follow `.agents/skills/implement-change/references/ui-checklist.md`.
- [x] 2.4 `bun run verify`, `bun run test:e2e` pass.

## P3. Connect (C) fixes and immediate relation creation

Needs: P5 (the shared label editor is built first; P3 wires the focus on completion).

- [x] 3.1 Fix the mouse-up branch in `apps/workspace/src/client/collab-app.ts`: in Connect mode, mouse up over another element completes the connection; mouse up over empty canvas cancels. Clear `connectSource`, `connectPreview`, and pending fields on cancel and on Escape. E2e: `[lw-chg-032/CONNECT-1]`, `[lw-chg-032/CONNECT-3]` (supports AC-19, AC-21).
- [x] 3.2 Fix the click-outside race: the document-level click-outside listener (line 3834-3850) ignores the event that opened a popup. Confirm first with a failing e2e test, then fix. E2e: `[lw-chg-032/CONNECT-2]` (supports AC-20).
- [x] 3.3 Fix the preview origin: `drawConnectPreview` (line 2304-2319) starts from the port point when a port is used, from the nearest side point otherwise, and snaps the end to the target port while hovering. E2e: `[lw-chg-032/CONNECT-4]` (supports AC-22).
- [x] 3.4 On completion, create the relation immediately with the last used relation type of the session (default: first valid type in `ARCH_RELATION_TYPES` for the element pair; if none valid, show a toast and do not create). Focus the inline label editor (from P5) on the new edge. Remove the four-field connect dialog from this flow. One undo step. E2e: `[lw-chg-032/CONNECT-1]`, `[lw-chg-032/CONNECT-5]`, `[lw-chg-032/CONNECT-6]`, `[lw-chg-032/CONNECT-7]` (supports AC-19, AC-23, AC-24, AC-25).
- [x] 3.5 Verify read-only session behaviour is unchanged. E2e: `[lw-chg-032/CONNECT-8]` (supports AC-26).
- [x] 3.6 `bun run verify`, `bun run test:e2e` pass.

## P4. Edge styles: remove Curve, add Straight, schema validation

Needs: P0.

- [x] 4.1 Change `EDGE_ROUTINGS` to `['orthogonal', 'straight']` in `packages/arch-core/src/schema/arch-types.ts:35`. Default when absent is `orthogonal`. Update `schemas/archjson/1.json` lines 105 and 120 (tighten enum in place, same revision URI per ADR-006). Unit test: `[lw-chg-032/EDGE-STY-2]` (supports AC-2).
- [x] 4.2 Delete the quadratic path kind, `computeQuadraticPath`, `quadraticCurveTo` drawing code, bezier sampling in hit-test, and all curved branches in `packages/arch-render/src/editor/edge-geometry.ts` and `edges.ts`. Delete curved branches in `packages/arch-collab/src/y-arch-sync.ts` (lines 443, 574, 1927-1945). Hit testing uses polylines only. Unit tests: `[lw-chg-032/EDGE-STY-3]`, `[lw-chg-032/EDGE-STY-5]` (supports AC-3, AC-5).
- [x] 4.3 Add Straight rendering: one segment between the two ports, no waypoints, label at midpoint, arrowhead along the segment. Unit test: `[lw-chg-032/EDGE-STY-3]` (supports AC-3).
- [x] 4.4 Update the UI: replace `btn-routing-curve` / `btn-routing-elbow` with Elbow | Straight segmented control in `apps/workspace/public/index.html:240-241`. Remove the dead `#btn-routing-legacy` handler in `collab-app.ts:4063-4080`. Update `viewbar.ts:24-30`. New locale keys in en, ru, zh-CN (replace `route.curve`, `route.curveTitle`). Follow `.agents/skills/implement-change/references/ui-checklist.md`. E2e: `[lw-chg-032/EDGE-STY-1]`, `[lw-chg-032/EDGE-STY-4]` (supports AC-1, AC-4).
- [x] 4.5 Update `docs/ARCH-DIAGRAM-MODEL-FOR-AI.md:89`, `docs/ARCHJSON-LLM-PLAYBOOK.md`, and the forbidden-shapes list (LW-FR-MDL-006) to name `curved` as no longer valid.
- [x] 4.6 Refresh golden images only through the explicit golden script. Review the diff. Report which images changed and why (default changed from Curve to Elbow).
- [x] 4.7 `bun run verify`, `bun run test:e2e` pass.

## P5. Edge label: shared label rectangle, hit test, inline editor

Needs: P4.

- [x] 5.1 Extract `edgeLabelRect(edge, path, viewport, measure)` as a pure function in `packages/arch-render`. Use it in `drawEdge` (`packages/arch-render/src/editor/edges.ts:149-190`) and in a new `hitTestEdgeLabelAtWorld` in `hit-test.ts`. For an empty label, return a default-size rectangle at the anchor. Unit test for the rectangle extraction.
- [x] 5.2 Build the inline editor: an absolutely positioned `<input>` over the canvas, theme tokens only, `data-testid`, scaled with zoom, current text selected. Enter or blur saves; Escape cancels; IME composition respected; empty value removes the label. Saving uses the dialog's write path (`yPatchRelation`, `patchRelationAddInTimeLayer`), one undo step. E2e: `[lw-chg-032/LABEL-1]`, `[lw-chg-032/LABEL-2]`, `[lw-chg-032/LABEL-3]`, `[lw-chg-032/LABEL-4]`, `[lw-chg-032/LABEL-6]` (supports AC-27 to AC-30, AC-32).
- [x] 5.3 Double click on a label opens the editor. Double click on the edge line away from the label still opens the modal popup. Read-only relations (inherited baseline, read-only session) open the read-only dialog with the reason shown. E2e: `[lw-chg-032/LABEL-5]`, `[lw-chg-032/LABEL-7]` (supports AC-31, AC-33).
- [x] 5.4 Keyboard: Enter on a selected edge opens the editor. E2e: `[lw-chg-032/LABEL-8]` (supports AC-34).
- [x] 5.5 Follow `.agents/skills/implement-change/references/ui-checklist.md` (keyboard access, theme tokens, locale keys, `data-testid`).
- [x] 5.6 `bun run verify`, `bun run test:e2e` pass.

## P6. One-click reset of manual edge bends

Needs: P4.

- [x] 6.1 Replace the Auto and Edit path text buttons (`#sel-route-auto`, `#sel-route-manual` in `apps/workspace/public/index.html:200-201`) with icon buttons in the existing toolbar style: Straighten (clear waypoints, set style override to `straight`, reset handles to facing sides), Elbow (clear waypoints, style `orthogonal`), Edit path. Same actions in the edge context menu and command palette. Locale keys in en, ru, zh-CN. E2e: `[lw-chg-032/EDGE-RST-1]`, `[lw-chg-032/EDGE-RST-5]` (supports AC-6, AC-10).
- [x] 6.2 Make bending explicit: a drag on an unselected edge selects it without bending (remove the `edgeBendPending` auto-bend at `collab-app.ts:3065`, `:3309-3340`). Waypoint handles appear only for the selected edge. E2e: `[lw-chg-032/EDGE-RST-2]` (supports AC-7).
- [x] 6.3 Double click on a waypoint removes it. Escape during a waypoint drag cancels and returns the waypoint to its start. E2e: `[lw-chg-032/EDGE-RST-3]`, `[lw-chg-032/EDGE-RST-4]` (supports AC-8, AC-9).
- [x] 6.4 Fix `positionToolbar` (`collab-app.ts:1986`) to clamp all four sides. Show the reset action in the toolbar when a manual route is stale (> `ROUTE_STALE_THRESHOLD` = 96 px). E2e: `[lw-chg-032/EDGE-RST-6]` (supports AC-11).
- [x] 6.5 One action, one undo step, in every case. Verify with e2e.
- [x] 6.6 `bun run verify`, `bun run test:e2e` pass.

## P7. Presentation profile: vocabulary move, schema, resolver, built-in profiles (ADR-022 steps 1-4)

Needs: P4.

- [x] 7.1 (Step 1) Move presentation vocabulary out of `packages/arch-core/src/schema/arch-types.ts` into a new `packages/arch-core/src/presentation/` module: `NODE_KINDS`, `EDGE_FLOWS`, `EDGE_ROUTINGS`, `EDGE_ROUTING_MODES`, waypoint and anchor schemas, `ArchIcon`, `AspectPresentationDefaults`, `DEFAULT_ASPECT_PRESENTATION`. Pure move; fingerprint test (P0) proves byte-equality. `scripts/check-boundaries.ts` now actively fails on reverse imports. Test: `[lw-chg-032/PRESENTATION-5]` (supports AC-51).
- [x] 7.2 (Step 2) Define `PresentationProfile` schema and resolver in the presentation module. Profile lives inside `.archjson` at project level under `presentationProfiles`; views reference a profile id. Rules keyed by type first, aspect second, default last. The current four-level cascade (`mergedNodePresentation` in `render-view.ts:34-70`) becomes the built-in default profile. Existing `presentationDefaults`, `aspectPresentation`, per-viewNode overrides are kept as per-view overrides on top of the profile. Test: `[lw-chg-032/PRESENTATION-1]` (supports AC-47).
- [x] 7.3 (Step 3) Implement type-keyed rules and a minimal profile switcher in the UI with two built-in profiles: (a) the current brand look, (b) a plain look without icons. E2e: `[lw-chg-032/PRESENTATION-1]`, `[lw-chg-032/PRESENTATION-2]`, `[lw-chg-032/PRESENTATION-4]` (supports AC-47, AC-48, AC-50).
- [x] 7.4 (Step 4) The renderer takes the resolved presentation (`ResolvedNodeStyle`, `ResolvedEdgeStyle`) by argument. Remove the global theme singletons (`getCanvasTheme`/`setCanvasTheme` in `theme.ts:122-134`, `FLOW_ARROW_STYLES` Proxy in `flow.ts`). Theme becomes part of the profile. Test: `[lw-chg-032/PRESENTATION-3]` (supports AC-49).
- [x] 7.5 `flow` stays a semantic property of relation types in `ARCH_RELATION_TYPES`; the arrowhead rendering per flow value moves to the profile as an `EdgeStyle` property.
- [x] 7.6 Add the MCP/agent tool `set_view_profile(viewId, profileId)` that writes only the view's profile reference. OPA policy allows this write for the agent role. Boundary script verifies the tool does not import model-write modules.
- [x] 7.7 Golden render parity: with the default profile, PNG output is unchanged. Refresh goldens only if the diff is reviewed and approved.
- [x] 7.8 `bun run verify`, `bun run test:e2e` pass.

## P8. Router: obstacle avoidance, port spreading, label placement behind `EdgeRouter` (ADR-022 step 5)

Needs: P4, P5, P6, P7.

- [x] 8.1 (Step 5) Define the `EdgeRouter` strategy interface in `packages/arch-render`. The router is a pure function: input node rectangles, container/group frames as obstacles, edges with side and manual flag; output per edge the polyline, final port points, and label rectangle. Cached by model revision; a node drag recomputes only edges touching moved nodes.
- [x] 8.2 Implement port spreading: edges sharing a node side are ordered by the position of their other end and spread along the side with minimum gap (start: `READABLE_PORT_GAP = 22`, `AUTOMATIC_PORT_CORNER_GUTTER = 16`, `BYPASS_CLEARANCE = 16`; tune on fixtures). Reciprocal edges get separate lanes. Port slots are computed at render time; the file keeps only the side id. Unit tests: `[lw-chg-032/EDGE-RTE-1]`, `[lw-chg-032/EDGE-RTE-3]` (supports AC-12, AC-14).
- [x] 8.3 Implement orthogonal grid search routing with obstacle clearance, endpoint stub, bend penalty, and separation from already routed segments. Reimplement ideas from archify (`route-quality.mjs` `shortestOrthogonalGridRoute`) in TypeScript; do not copy files verbatim. Straight style bypasses the router. Manual routes are never rerouted. Unit tests: `[lw-chg-032/EDGE-RTE-2]`, `[lw-chg-032/EDGE-RTE-7]` (supports AC-13, AC-18).
- [x] 8.4 Implement collision-free label placement: candidates along the owning route, rejected when they overlap nodes, other labels, or other routes; deterministic fallback ring. Replaces only the placement inside `edgeLabelRect` (from P5). Reimplement ideas from archify (`automatic-labels.mjs` `placeAutomaticLabels`). Unit test: `[lw-chg-032/EDGE-RTE-4]` (supports AC-15).
- [x] 8.5 Rounded corners (radius 8) as a drawing detail on the polyline only, not part of hit testing.
- [x] 8.6 Wire the router into canvas drawing, hit testing, and PNG/SVG export (LW-FR-RND-001). All three call the same `EdgeRouter` implementation chosen by the profile. E2e: `[lw-chg-032/EDGE-RTE-5]`, `[lw-chg-032/EDGE-RTE-6]`, `[lw-chg-032/PRESENTATION-6]` (supports AC-16, AC-17, AC-52).
- [x] 8.7 Quality unit tests on fixtures: zero automatic edge segments inside a node rectangle; minimum gap between ports on a side; zero label overlaps; route count equals edge count; router finishes under a stated time budget for N nodes.
- [ ] 8.8 If any code is ported from archify, record attribution in `NOTICE` and report to the maintainer.
- [x] 8.9 `bun run verify`, `bun run test:e2e` pass.

## P9. Split editor state into {model, layout, style}; shrink `collab-app.ts` (ADR-022 step 6)

Needs: P7, P8.

- [x] 9.1 (Step 6) Split the hybrid editor state (`RenderNode`/`RenderEdge` as canvas state `ui.spec` in `collab-app.ts`) into three separate states: {model, layout, style}. The write path (`writeNodeV2`, `writeEdgeV2` in `y-arch-sync.ts:955-1020`) composes them back into element + viewNode on save.
- [x] 9.2 Move presentation controls (toolbar for kind, fill, stroke, flow, routing) out of `apps/workspace/src/client/collab-app.ts` into their own module (e.g. `apps/workspace/src/client/presentation-controls.ts`).
- [x] 9.3 Fingerprint test (P0) proves the split is a pure refactoring: byte-equal model output before and after.
- [x] 9.4 Golden render parity: PNG output unchanged.
- [x] 9.5 `bun run verify`, `bun run test:e2e` pass.

## Close-out

- [x] C.1 Every scenario (AC-1..5 edge-styling, AC-6..18 edge-routing, AC-19..26 connect-tool, AC-27..34 edge-label-editing, AC-35..46 command-palette, AC-47..52 presentation-profile) has a test whose title carries `[lw-chg-032/<AREA>-n]`. No placeholder tests.
- [x] C.2 `bun run verify`, `bun run test:e2e`, `bun run check:plan`, `bun run check:acceptance`, `bash scripts/check-forbidden.sh`, `bun run check:lockfile` all pass.
- [x] C.3 Write `AGENT-REPORT-lw-chg-032-canvas-edges-palette-presentation.md` from `.github/pull_request_template.md` (not committed). Paste it as the PR body and as the final reply. Report: what changed, which golden images were refreshed, that the `archjson/1.json` enum was tightened in place, and any code or attribution taken from archify.
- [x] C.4 Mark the change done and regenerate `docs/plan/NEXT.md` after merge (`bun run plan:next`).
