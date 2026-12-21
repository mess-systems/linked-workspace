# Design: lw-chg-032-canvas-edges-palette-presentation

## Context

This design covers seven areas of work ordered as phases P0 through P9. Each phase is independently reviewable, ends with green `bun` checks and e2e for its own scenarios, and is one or more commits on the same branch. The architectural backbone is ADR-022 (presentation layer separation), which defines the target contract that the router (P8) and editor state split (P9) plug into.

Analysed at `main` commit `1f09d1e` (merge of PR #119). File and line references are from that commit.

## Goals / Non-Goals

**Goals:**

- exactly two edge styles: Elbow (default, `orthogonal`) and Straight (`straight`); Curve removed without legacy
- Connect (C) creates a relation on completion and focuses the inline label editor
- edge labels are editable in place by double click
- edges are routed around obstacles with spread ports and collision-free labels
- templates are chosen through the Ctrl+K palette; the Models three-dot menu is removed
- the palette has one header per group and visible keycaps in all locales
- presentation is a swappable layer: a profile can be changed without a single semantic byte changing

**Non-Goals:**

- node title inline editing (the editor introduced in P5 is reusable but node titles are out of scope)
- Figma writes (no frame exists; LW-UI frames are reference only)
- changes to the template API endpoints (`GET /api/templates`, `POST /api/templates/:id/instantiate`)
- a migration path for `curved` (ADR-006: one format, no migration)

## Decisions

### A. Edge styles: remove Curve, keep Elbow, add Straight (P4)

**Where Curve lives today:**

- Schema: `EDGE_ROUTINGS = ['curved', 'orthogonal']` in `packages/arch-core/src/schema/arch-types.ts:35`
- JSON Schema: `schemas/archjson/1.json` lines 105 and 120
- Yjs sync: `packages/arch-collab/src/y-arch-sync.ts:443`, `:574`, `:1927-1945`
- Renderer: `EdgePath` kind `'quadratic'` and `computeQuadraticPath` in `packages/arch-render/src/editor/edge-geometry.ts`
- UI: segmented control `btn-routing-curve` / `btn-routing-elbow` in `apps/workspace/public/index.html:240-241`
- Locale keys: `route.curve`, `route.curveTitle` in `apps/workspace/public/i18n/{en,ru,zh-CN}/strings.json`

**Decision:** `EdgeRouting` becomes `['orthogonal', 'straight']`. Default when absent is `orthogonal`. Straight draws one segment between the two ports, no waypoints, label at the midpoint, arrowhead along the segment. A file with `curved` fails validation with a message naming `orthogonal` and `straight`. The quadratic path kind, its drawing code, hit-test sampling and tests are deleted. Hit testing uses polylines only. The JSON Schema enum is tightened in place at the same revision URI (ADR-006: no version field, no negotiation).

**Per-edge routing override:** kept on `viewEdge` (`arch-project.ts:138`). P6 uses it for "Straighten". An override that equals the view default is dropped on write (stored only when it differs from the view default).

**UI:** the view control becomes **Elbow | Straight**, new locale keys in en, ru and zh-CN, the dead `#btn-routing-legacy` handler is removed.

### B. One-click reset of manual edge bends (P6)

**Decision:** Replace the Auto and Edit path text buttons with icon buttons in the existing toolbar style: **Straighten** (clear waypoints, set the edge style override to `straight`), **Elbow** (clear waypoints, style `orthogonal`), and **Edit path**. Same actions in the edge context menu and in the command palette.

**Bending is explicit:** a drag on an unselected edge selects it and does not bend it. Waypoint handles appear only for the selected edge. (Alternative considered: handles always visible; rejected because it clutters the canvas.)

**Double click on a waypoint removes it.** Escape during a waypoint drag cancels the drag and returns the waypoint to its start position.

**Stale routes:** when a manual route is stale (nodes moved more than `ROUTE_STALE_THRESHOLD` = 96 px), the same reset action is shown in the toolbar.

**Toolbar visibility:** `positionToolbar` clamps all four sides, not just left/right/top, so the toolbar stays fully visible when the label point is outside the canvas.

**Straighten and handles:** Straighten also resets `sourceHandle` and `targetHandle` to the facing sides (the sides chosen by `facingHandleIds`). Rationale: a straight line between arbitrary held-over handle positions from a previous elbow route would look broken; resetting to facing sides gives a predictable result.

**Undo:** one action, one undo step, in every case above.

### C. Connect (C) creates relations (P3)

**Root causes (main 1f09d1e):**

1. Mouse up has a branch only for `portDrag`; in Connect mode it falls through to the generic reset, leaves `connectSource` and `connectPreview` set, and opens nothing.
2. Click-click: the document-level "click outside closes the popup" listener runs after the canvas listener of the same event and closes the popup that the canvas listener just opened.
3. The preview starts at the node centre, ignoring `connectSourceHandle`.

**Decision:**

1. Mouse down on an element starts the connection; releasing over another element completes it; releasing over empty canvas cancels. Click source then click target keeps working. Escape cancels in all cases and clears `connectSource`, `connectPreview` and the pending fields.
2. **On completion, create the relation immediately** with the last used relation type of this session. The default for the first relation of a session: the first type in `ARCH_RELATION_TYPES` that is valid for the element pair per the type rules; if no type is valid for the pair, the relation is not created and a toast explains why. Focus the inline label editor (section D) on the new edge. Relation type, flow and properties remain editable through the edge toolbar and the inspector. The four-field connect dialog is removed from this flow. Creation is one undo step.
3. **Click-outside race fix:** handle completion on mouse up. The click-outside listener ignores the event that opened a popup (checks `event === popupOpeningEvent` and skips). This is the chosen fix; the alternative (deferring completion to the next task via `setTimeout`) is rejected because it introduces a visible delay.
4. **Preview origin:** draw the preview from the port point when a port is used, from the nearest side point of the source otherwise, and snap the end to the target port while hovering a target.
5. P3 depends on the label editor of P5. **Decision:** build P5 before P3. The shared editor is built first; P3 wires the focus on completion. This keeps every phase green.

### D. Edit an edge label in place (P5)

**Decision:**

1. Extract the label rectangle into one pure function `edgeLabelRect(edge, path, viewport, measure)` in `packages/arch-render`, used by `drawEdge` and by a new `hitTestEdgeLabelAtWorld`. For an empty label it returns a default-size rectangle at the anchor so the editor can open on a new edge.
2. Double click on a label opens the inline editor at that rectangle, scaled with zoom, current text selected. The editor is an absolutely positioned `<input>` over the canvas, theme tokens only, with `data-testid`.
3. Enter or blur saves; Escape cancels; IME composition is respected; an empty value removes the label (same as the dialog).
4. Saving uses the dialog's path (`yPatchRelation`, `patchRelationAddInTimeLayer`), in one undo step. When the relation is read-only (inherited baseline relation in a time layer, or read-only session), no editor opens and the read-only dialog opens instead with the reason shown (locale key `edge.originInherited`). **Decision: open the read-only dialog.** Alternative considered: show a toast only; rejected because the dialog already explains the read-only state and allows viewing all fields.
5. Double click on the edge line, away from the label, still opens the modal edge popup.
6. Keyboard: Enter on a selected edge starts the same editor.
7. The same editor is opened programmatically after Connect (section C), even when the label would otherwise be hidden by level of detail.

**Design question: add a label by double click on a label-less edge line?** No. Double click on the line opens the dialog (existing behaviour). The inline editor opens only on an existing label rectangle or programmatically after Connect. Rationale: keeps the gesture unambiguous.

**Node titles:** out of scope. The editor component is built to be reusable.

### E. Command palette: templates, group headers, keycaps (P1, P2)

#### E2. Palette bugs (P1)

**Root causes:**

1. `buildCommands()` in `apps/workspace/src/client/ui/commands.ts` lists commands in an order that interleaves groups. `render()` in `command-palette.ts:46-50` prints a group title each time the group changes. `GROUP_ORDER` at `command-palette.ts:10` is declared and never used.
2. `applyCatalog` in `apps/workspace/src/client/i18n.ts:73-76` assigns `el.textContent` to every `[data-i18n]` element, which deletes child `<kbd>` elements.

**Decision:**

1. Group the filtered commands by `GROUP_ORDER` (stable inside a group) before rendering. One header per group. Keyboard navigation and Enter follow the displayed order. `GROUP_ORDER` is now used; the constant stays.
2. **Keycap preservation:** put `data-i18n` on an inner span that holds only the text and keep the `<kbd>` outside it. Apply this pattern to the palette footer and the three view menu items (Grid, Snap, Map). `applyCatalog` is unchanged; the HTML structure fixes the bug. Alternative considered: give `applyCatalog` a way to translate only a text node; rejected because it adds implicit behaviour to a blunt instrument.
3. Tests: a unit test for the grouping; a unit test that fails when a `[data-i18n]` element has element children; an e2e check of the footer keycaps in en, ru and zh-CN.

#### E1. Templates through Ctrl+K, remove the Models menu (P2)

**Decision:**

1. "New from template..." opens a second palette step: a searchable list of templates (name, plus a short description if the data has one). Typing filters; Enter creates the model and opens it; Escape goes back one step. Typing a template name in the first step also lists "New from template: <name>" results.
2. Fetch the list once per open and per language change with one in-flight request (fixes the duplicates caused by two overlapping `refreshTemplatesMenu` calls). Show a plain error line when unavailable (existing key `menu.templatesUnavailable`).
3. **Remove the three-dot menu button and its dropdown from the Models header completely**, the `menu.models` locale keys and `refreshTemplatesMenu`. The header keeps Refresh only.
4. After creating from a template, open the new model (existing behaviour) and confirm with the existing toast.
5. Strings in en, ru, zh-CN; `data-testid` on steps and rows; e2e through `forEachViewport`.

**Design question: keep a one-click sidebar entry?** No. The palette is the single entry point for template creation. A plus button next to Refresh would duplicate the affordance. Alternative considered: show templates as the first rows of an empty workspace; rejected as out of scope for this change.

### F. Obstacle-avoiding routing, port spreading, collision-free labels (P8)

**Decision: own grid router in TypeScript.**

Alternatives considered:

| Option | Verdict |
|---|---|
| Own grid router in TypeScript | **Chosen.** Full control over port spreading, label placement, caching, and the `EdgeRouter` interface. No new dependency. Reimplements ideas from archify (Apache-2.0/MIT) without copying files verbatim. |
| ELK ORTHOGONAL edge sections | Rejected. ELK routes only at layout time and moves nodes; the editor needs incremental recompute on drag. Using only ELK's edge sections while discarding its node movement would fight the library. |
| Hybrid (ELK for initial layout, own router for edges) | Rejected for now. Adds complexity without proven benefit; the own router can be replaced behind the `EdgeRouter` interface later if needed. |

**Persistence:** persist nothing new. Port slots are computed at render time from the set of edges on the side; the file keeps only the side id (`sourceHandle`, `targetHandle`). Alternative considered: per-edge port slots persisted in the file; rejected because it bloats the model with derived data and complicates collaboration.

**Router contract:**

- Pure function in `packages/arch-render` (no canvas, world coordinates).
- Input: node rectangles, container and group frames as obstacles, edges with side and manual flag.
- Output: per edge the polyline, the final port points, and the label rectangle.
- Cached by model revision; a node drag recomputes only the edges touching moved nodes.
- Canvas drawing, hit testing, and PNG/SVG export (LW-FR-RND-001) all call it.
- Sits behind the `EdgeRouter` strategy interface defined by ADR-022.

**Port spreading:** edges that share a node side are ordered by the position of their other end and spread along the side with a minimum gap. Starting numbers from archify: `READABLE_PORT_GAP = 22`, `AUTOMATIC_PORT_CORNER_GUTTER = 16`, `BYPASS_CLEARANCE = 16`; tune on fixtures. Reciprocal edges A->B and B->A get separate lanes.

**Routing:** orthogonal grid search with obstacle clearance, an endpoint stub, a bend penalty, and separation from already routed segments. Straight style bypasses the router. Manual routes (waypoints) are never rerouted.

**Label placement:** candidates along the owning route, rejected when they overlap nodes, other labels, or other routes; a deterministic fallback ring. Replaces only the placement inside `edgeLabelRect` (section D).

**Rounded corners:** radius 8, a drawing detail on the polyline only, not part of hit testing.

**Quality checks (unit tests on fixtures):** zero automatic edge segments inside a node rectangle; minimum gap between ports on a side; zero label overlaps; route count equals edge count; the router finishes under a stated time budget for N nodes.

**Attribution:** ideas reimplemented from archify (`tt-a1i/archify`, Apache-2.0 and MIT dual licence; linked-workspace is AGPL-3.0-only). No files copied verbatim. If any code is ported, attribution is recorded in `NOTICE` and reported to the maintainer.

### G. Architecture: presentation profile (ADR-022) (P0, P7, P9)

See `docs/adr/ADR-022-presentation-layer-separation.md` for the full decision record. Summary of the target contract:

- **L0 Model (semantic):** elements, relations, properties, time layers. No import from presentation or layout.
- **L1 View layout:** which elements a view shows, positions, sizes, containers, ports, manual waypoints. Geometry only.
- **L2 Presentation profile:** a named set of rules mapping element type, aspect, tag, or relation type to `NodeStyle` and `EdgeStyle`, plus theme tokens. Rules keyed by type first, aspect second, default last. A view selects a profile. At least two built-in profiles ship with the application.
- **L3 Renderer and router:** receives a resolved presentation (`ResolvedNodeStyle`, `ResolvedEdgeStyle`) and an `EdgeRouter` strategy. No global theme, no reading of model fields for style.
- **Behaviour** (commands, write path, OPA policy, proposals, MCP and agent tools, model import and export) takes L0 and L1 types only and cannot import L2.

#### G.1 Where does the profile live?

**Decision: inside `.archjson`.** Views reference a profile id; profiles are defined at project level under a `presentationProfiles` key. The file is the single model format (ADR-006); a separate sidecar file would create a second source of truth and complicate collaboration (Yjs sync, import/export).

**Existing `presentationDefaults`, `aspectPresentation`, per-viewNode overrides:** kept as per-view overrides on top of the profile. They are not removed (ADR-006 "no legacy" applies to format versions and deprecated aliases, not to a legitimate override mechanism). The resolution cascade becomes: per-viewNode override -> view `presentationDefaults` -> profile rule (type -> aspect -> default) -> built-in fallback. The current four-level cascade is reinterpreted as the built-in default profile plus overrides.

#### G.2 Is `flow` semantic or style?

**Decision: `flow` is a semantic property of a relation type.** It describes the meaning of the relation class (read, write, control, data, async, feedback), not just the arrow style. `ARCH_RELATION_TYPES` keeps its `flow` field. The *arrowhead style* that renders a flow (filled, open, dashed line) moves to the presentation profile as an `EdgeStyle` property keyed by flow value. Today `flow` is both; the split makes the semantic part stay in the model and the rendering part move to L2.

#### G.3 Per-element overrides

**Decision: allowed on top of a profile.** Per-viewNode style overrides (fill, stroke, icon, etc.) remain valid and take precedence over profile rules. Rationale: a person must be able to highlight one element without editing the profile. The override is stored in the view (L1/L2 boundary of the file), not in the semantic element record (L0).

#### G.4 How does an agent or MCP client choose a profile?

**Decision: through a dedicated tool that sets only the view's profile reference.** The MCP/agent tool `set_view_profile(viewId, profileId)` writes only the profile id on the view record. It cannot change element types, relation types, or any L0 data. The OPA policy allows this write for the agent role; the boundary script (`scripts/check-boundaries.ts`) fails if the tool's code path imports model-write modules. The agent gains the power to change *how the model looks*, never *what the model says*.

#### ADR-022 steps mapped to phases

- Step 0 (P0): invariant tests and golden parity harness, no behaviour change.
- Step 1 (P7): move presentation vocabulary out of `arch-types.ts` into a presentation module (pure move).
- Step 2 (P7): define `PresentationProfile` (schema, resolver); the current cascade becomes the built-in default profile.
- Step 3 (P7): type-keyed rules and a minimal profile switcher in the UI with two built-in profiles.
- Step 4 (P7): the renderer takes the resolved presentation by argument; remove the global theme from draw functions; theme becomes part of the profile.
- Step 5 (P8): `EdgeRouter` strategy interface; the section F router is its first implementation, chosen by the profile.
- Step 6 (P9): split editor state into {model, layout, style} instead of the hybrid; move presentation controls out of `collab-app.ts` into their own module.

#### Invariants (enforced by tests and `scripts/check-boundaries.ts`)

1. **Fingerprint test:** for a set of fixtures, the serialised elements, relations, and time-layer deltas are byte-equal before and after switching profile, theme, icon set, edge style, or any colour.
2. A style action never changes an element type or relation type; changing a type never changes a profile rule.
3. Arch-core model modules do not import the presentation module; behaviour packages do not write presentation keys; the renderer does not read style fields from the model record.
4. **Golden render parity:** with the default profile, PNG output of the current fixtures is unchanged by every step that claims to be a pure move.

## Risks and Mitigations

| Risk | Mitigation |
|---|---|
| P3 and P5 interdependence (label editor) | Build P5 before P3; P3 wires the focus on completion. Every phase stays green. |
| Golden images change when the default edge style changes from Curve to Elbow | Refresh goldens only through the explicit golden script; review the diff; report which images changed. |
| Router performance on large fixtures | Cache by model revision; recompute only edges touching moved nodes; unit test asserts a time budget. |
| archify licence compatibility | Reimplement ideas, do not copy files. Record attribution in `NOTICE` if any code is ported. linked-workspace is AGPL-3.0-only; archify is Apache-2.0/MIT dual: compatible for reimplementation. |
| `collab-app.ts` is 4900 lines and touches everything | P9 splits it last, after all behaviour changes are in. The split is mechanical: move presentation controls to their own module, split state into {model, layout, style}. |

## Open Questions

None. All design questions in the issue are answered above with a recommendation.
