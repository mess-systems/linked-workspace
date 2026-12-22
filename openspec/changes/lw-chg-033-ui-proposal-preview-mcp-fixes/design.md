# Design: lw-chg-033-ui-proposal-preview-mcp-fixes

## Context

This design covers five phases P0-P4 from issue #125 (maintainer report of
2026-12-22). Each phase is independently reviewable, ends with green `bun` checks and
e2e for its own scenarios, and is one or more commits on the implementation branch.

Analysed at `main` commit `f807d94` (merge of PR #124, lw-chg-032). File and line
references are from that commit. The issue's root-cause claims were re-verified
against this commit; two claims needed correction and are noted below:

- The initialize handshake already accepts `2025-06-18` and `2025-11-25`
  (added by lw-chg-021); only `2025-03-26` is still rejected, and `params._meta` is
  still required (`apps/workspace/src/workspace/mcp.ts:1427`, `:1442-1443`).
- `apps/workspace/src/workspace/layout-validation.ts` already exists and is already
  wired into `handleValidateOperations` (mcp.ts:1149) and `canvas_act` (mcp.ts:800)
  for node-level warnings (TITLE_CLIPPED, NODE_OVERLAP, OUTSIDE_CONTAINER,
  OUTSIDE_VIEW). The P4 gap is edge-label clip/collide warnings only.

## Goals / Non-Goals

**Goals:**

- P0: bottom toolbar, shared text dialog and Library panel lay out cleanly at every viewport
- P1: a person sees a visual preview of any pending proposal before accepting; `render_png` renders pending proposals
- P2: routed edge labels stay inside containers; exported PNGs auto-fit content; container headers wrap; no raw property-count line on node cards
- P3: standard MCP clients (2025-03-26 ... 2026-07-28) connect; resources/prompts are discoverable; error flag, status vocabulary and staleness are consistent
- P4: `proposal_list` works without a model id; operation schemas are precise; responses are compact by default; view properties and containers are editable via operations; validation reports layout warnings incl. edge labels

**Non-Goals:**

- strategic agent-memory features listed as out of scope in issue #125
- Figma writes of any kind (no frame exists for the new UI; see Open Questions)
- dependency changes (none needed)
- changes to the archjson file format (`schemas/archjson/1.json` unchanged; confirm during implementation)
- rewriting the requirements repository texts (owned by mess-systems/requirements; the conflicts below are flagged for the maintainer)

## Decisions

### A. P0 - Editor chrome layout regressions

Verified root causes at `f807d94`:

- `apps/workspace/public/index.html:240-243` inserts `label.viewbar-profile` +
  `select#profile-select` inside `#tool-island`; `app.css:730-731` fixes
  `--island-w: 723px` / `--island-h: 49px` and `app.css:855-857` fixes the island to
  those values; no `.viewbar-profile` / `#profile-select` rule exists anywhere.
- `app.css:1137` scopes full-width input styling to `#settings-modal .modal input`
  only; `.modal .btn-group` (`app.css:517-519`) has
  `margin: 0 calc(-1 * var(--space-6))`; no `#text-modal-input` rule exists.
- `apps/workspace/src/client/library.ts:74-105,143-186` builds `.lib-item` buttons
  with `.dot`, `.lib-name`, `.lib-type` (raw enum) and optional `.lib-in-view`;
  `app.css:445-450` styles `.lib-item` as `display: block` with no rules for the
  inner parts; `app.css:1271` sets `.library-pack-source { word-break: break-all; }`.

**Decision A1 (tool island):** `#tool-island` sizes to its contents
(`width: auto; max-width: calc(100% - 32px); min-height: var(--island-h)`), keeps
`flex-wrap: nowrap`, and `.viewbar-profile` + `#profile-select` become one compact
inline-flex control matching the height and typography of `.seg` and the island
buttons. Verified at 1280x720, 1024x640 and 1280x557 via `forEachViewport` e2e.

**Decision A2 (text dialog):** shared modal form styling in `app.css` for
`.modal input[type="text"]` / `#text-modal-input` (`width: 100%;
box-sizing: border-box; margin-bottom: var(--space-4)`), and `.modal .btn-group` gets
clean vertical separation from body content. Applies to every user of the shared
text modal, not only the time-layer dialog.

**Decision A3 (Library panel):** `.lib-item` becomes a flex row with gap: aligned
color dot, primary name, muted human-readable type label resolved through the type
catalog label (`meta.label`) instead of the raw enum, right-aligned `in view` pill
badge. `.library-group-label` is styled; the Cloud presets block (with its nesting
rules note) gets clear section separation from the Model elements list.
`.library-pack-source` switches from `word-break: break-all` to
`overflow-wrap: anywhere` (full URL stays in `href`/`title`).

### B. P1 - Proposal visual preview and render_png for pending proposals

Verified root causes: `apps/workspace/src/client/proposals-ui.ts:301-418`
(`renderDetail`) renders only text provenance, operation rows or added/changed/removed
counters, then Accept/Reject - no canvas integration anywhere in the file.
`apps/workspace/src/workspace/mcp.ts:1160-1197` (`handleRenderPng`) reads only
`readModel(deps.archjsonDir, modelId)`; its input schema (mcp.ts:330-333) is
`{ modelId, viewId? }`.

**Decision B1 (UI preview mechanism):** the preview renders on the main canvas in a
clearly badged, read-only "Proposal preview" mode (a banner plus a visual treatment
distinct from the live model), with a view switcher when the proposal has several
views. Deselecting the proposal or closing the panel restores the live view. The
preview never writes to the Yjs doc or the saved model: it renders a resolved
`ArchProject` produced server-side (Decision B2) through the existing render pipeline.
A separate floating preview pane was considered and rejected: it duplicates zoom/fit
plumbing and splits attention; the badged main-canvas mode reuses everything.

**Decision B2 (server preview resolution):** a server endpoint resolves the proposed
`ArchProject` for a proposal id: `model_create` and `import` proposals resolve their
stored proposal document directly; `operations` proposals compute the post-apply
project via the existing `applyOperations` on a copy. The UI fetches this resolved
project (plus the view list) and renders it read-only. The same resolution function
backs the MCP `render_png` extension (Decision B3), so UI and MCP agree on what a
proposal means.

**Decision B3 (render_png proposalId):** `renderPngInputSchema` gains optional
`proposalId` alongside `modelId` and `viewId`. With `proposalId`, the server resolves
the proposal per Decision B2 (pending `model_create` works even though the live model
does not exist), applies operations for `operations` proposals on a copy, and renders
the requested `viewId`, defaulting to the first view. Without `proposalId` the
behaviour is unchanged.

**Decision B4 (structured change list):** before Accept, the panel lists added /
changed / removed elements, relations and views with names and types (resolved through
the type catalog labels), not raw counts. For `operations` proposals the existing
per-operation rows remain and gain the same readable naming.

### C. P2 - Headless and export PNG render fixes

Verified root causes at `f807d94`:

- `packages/arch-render/src/editor/edge-router.ts:880-882` (`placeLabel`) rejects any
  candidate label rect overlapping the full bounding box of every GROUPING frame,
  while `edge-label.ts:55-72` already clamps GROUPING obstacles to the ~24px title
  band for interactive placement - the two paths disagree.
- `packages/arch-render/src/editor/export.ts:21-44`
  (`computeDiagramExportLayout`) computes bounds over `spec.nodes` only and floors at
  800x600 (`:35`, `:38-39`).
- `packages/arch-render/src/editor/nodes.ts:291` calls
  `layoutWrappedText(ctx, t, maxW, 1, ...)` for GROUPING titles and draws only
  `lines[0]`; `nodes.ts:192` draws the literal `props: ${propCount}` line.

**Decision C1 (placeLabel vs frames):** the router's label placement treats GROUPING
frames the way `edge-label.ts` does - only the header band (top ~24px, shared constant
with the interactive path) and the border strokes block a label; the interior stays
available for labels of edges that live inside the container. The fallback ring
(radius 48...208, edge-router.ts:927-933) is tightened and labels stay anchored near
their owning edge. The header-band height becomes one shared constant used by both
`edge-label.ts` and `edge-router.ts` so Decision C3 cannot desynchronize them.

**Decision C2 (export bounds):** `computeDiagramExportLayout` includes routed edge
polylines (`edge.routed` from the lw-chg-032 wiring), manual waypoints and resolved
edge label rects in the bounding box, plus uniform padding; the 800x600 floor is
removed and replaced by content bounds with a small minimum (320x200) applied only
when the content is empty or tiny. Golden render fixtures that change are refreshed
through the explicit golden script and listed in the implementation PR (expected:
fixtures with edges or labels near bounds; the P2 node-card change also affects them).

**Decision C3 (container headers):** GROUPING / composite-symbol headers wrap onto up
to two lines via `layoutWrappedText(..., maxLines = 2, ...)`; the header band height
grows to fit (shared constant with C1). Ordinary node titles keep the existing
single-line ellipsis behaviour (LW-FR-RND-010 unchanged for them).

**Decision C4 (props line):** the raw `props: N` line is removed from node cards on
both the interactive canvas and exported PNGs (maintainer decision recorded in issue
#125). Properties remain inspectable in the Inspector. This narrows LW-FR-RND-010 /
LW-FR-RND-011 texts - see "Requirement text conflicts".

### D. P3 - MCP protocol compatibility and consistency

Verified root causes at `f807d94`: version check at `mcp.ts:1427` rejects anything
outside {2026-07-28, 2025-11-25, 2025-06-18}; `params._meta` required at
`:1442-1443`; `legacy: 'reject'` at `:1465`; capabilities declared as
`{ tools: {} }` only (`:1329`) with no resources/prompts handlers; failure return of
`handleValidateOperations` (`:1142-1147`) lacks `isError` while `canvas_act` sets it
via `toolErrorShape` (`:383`); `mcpProposalStatus` (`:513-517`) maps stored `pending`
to `open` while `model_create`/`canvas_act` return `pending`; `isProposalStale` /
`isModelCreateProposalStale` (`proposals.ts:215-230`) never check `proposal.status`.

**Decision D1 (handshake):** the accepted revision set becomes
{2025-03-26, 2025-06-18, 2025-11-25, 2026-07-28}. A standard JSON-RPC client that
sends no `params._meta` and no custom `Mcp-Method`/`Mcp-Name` headers gets the
standard handshake and tool access; the custom envelope path keeps working unchanged
for existing 2026-07-28 clients. Malformed JSON-RPC still gets the actionable
structured error (the accepted "actionable error" requirement keeps its meaning for
malformed requests). The server advertises the revision it speaks in the initialize
result per the MCP spec.

**Decision D2 (resources/prompts):** the server declares `resources` and `prompts`
capabilities; `resources/list` returns the archjson schema resource
(`archjson://schema/v1`), `resources/read` returns the published JSON Schema
(`schemas/archjson/1.json` content), `prompts/list` returns `{ prompts: [] }`. No
prompt templates are defined yet; the capability exists so discovery never answers
-32601.

**Decision D3 (isError):** `handleValidateOperations` sets `isError: true` whenever
`outcome.ok === false`, matching `canvas_act`'s existing `toolErrorShape` behaviour.

**Decision D4 (status vocabulary):** one vocabulary everywhere - `pending` until
decided, then `accepted`/`rejected` - across `model_create`, `canvas_act`,
`canvas_import`, `proposal_list`, `proposal_get` and the REST endpoints.
`mcpProposalStatus` stops mapping `pending` to `open`. **BREAKING** for clients
comparing against `open`. This contradicts the accepted LW-FR-REV-003 text (`open` /
`accepted` / `rejected`) - see "Requirement text conflicts"; the issue (maintainer
decision) wins, the requirements repository text needs updating.

**Decision D5 (stale):** `isProposalStale` and `isModelCreateProposalStale`
short-circuit to `false` whenever `proposal.status !== 'pending'`; staleness stays
meaningful only for undecided proposals.

### E. P4 - MCP ergonomics and canvas_act extensions

Verified root causes at `f807d94`: `proposalListInputSchema` requires `modelId`
(`mcp.ts:318-320`); `operationSchema` is one flat `z.object` with every field optional
(`mcp.ts:256-277`); `canvas-ops.ts` validates/applies exactly six operations
(`add_element`, `add_relation`, `update_element`, `remove`, `place`, `auto_layout`);
`layout-validation.ts` exists with node-level warnings already wired into both tools.

**Decision E1 (proposal_list):** `modelId` becomes optional. When omitted, the tool
lists proposals across all models plus all pending `model_create` proposals; an
optional `status` filter (`pending` / `all`) narrows the result.

**Decision E2 (discriminated union):** `operationSchema` becomes
`z.discriminatedUnion('op', [...])` with one variant per operation, so `tools/list`
JSON Schema marks each operation's required fields (notably `update_element.set` as a
required object). Tool descriptions gain concise usage examples. `canvas_act` and
`validate_operations` share the same schema module so they cannot drift.

**Decision E3 (includePreview):** both tools gain optional `includePreview?: boolean`
defaulting to `false` (maintainer decision recorded in issue #125). When false, the
response omits the full model `preview` and returns `ok`, per-operation `results`,
`warnings`, `conflicts` and a compact diff/count summary. When true, the full
post-proposal model JSON is included as today. **BREAKING** for clients that relied
on the default preview; this narrows LW-FR-AGT-012's mandated preview - see
"Requirement text conflicts".

**Decision E4 (view/composite operations):** new operations: `update_view`
(`edgeRouting`, `name`, `description`) and `upsert_composite` / `remove_composite`
(domain label, bounds, member refs) for `compositeSymbols`. They validate and apply
through the same proposal flow as the existing six; no full-document `canvas_import`
fallback is needed. The JSON Schema (`schemas/archjson/1.json`) is not changed -
these operations write existing view/composite fields.

**Decision E5 (layout warnings):** `layout-validation.ts` gains edge-label checks
(new warning codes, e.g. `LABEL_CLIPPED`, `LABEL_COLLISION`) alongside the existing
node-level codes; `validate_operations` and `canvas_act(dryRun: true)` already surface
`validateLayout` output, so the new codes flow into responses without plumbing
changes. Warnings inform; they never silently rewrite the model.

## Requirement text conflicts (for the maintainer)

The issue's decisions narrow four accepted requirement texts in
mess-systems/requirements. This proposal follows the issue; the requirements
repository texts need matching updates (owned by the maintainer, not by this change):

1. **LW-FR-REV-003** states change-set states `open`/`accepted`/`rejected`; Decision
   D4 unifies on `pending`/`accepted`/`rejected` (issue decision).
2. **LW-FR-AGT-010** pins MCP revision `2026-07-28`; Decision D1 adds backward
   compatibility with 2025-03-26/2025-06-18/2025-11-25 (issue decision).
3. **LW-FR-AGT-012** mandates a full model preview in every `canvas_act` result;
   Decision E3 makes it opt-in via `includePreview` (issue decision, marked as
   maintainer decision in the issue).
4. **LW-FR-RND-010 / LW-FR-RND-011** assume an ellipsis-truncated title and an
   existing property-count line on node cards; Decisions C3/C4 wrap container headers
   to two lines and remove the property-count line (issue decision, marked as
   maintainer decision in the issue).

Additionally, no requirement currently covers: MCP `resources/*`/`prompts/*`
(Decision D2), visual diagram preview in the review UI as distinct from a textual
diff (Decision B1), `render_png` of unapplied proposals (Decision B3), export
auto-fit bounds (Decision C2), per-operation JSON Schema exposure (Decision E2),
cross-model `proposal_list` (Decision E1), edge-label layout warnings (Decision E5),
and the bottom toolbar / text-input dialog as layout subjects (Decisions A1/A2).
The delta specs add these as new requirements; the maintainer may want matching
entries in the requirements repository.

## Figma

Referenced frames (read-only; no Figma writes in this change):

- LW-UI-019 "Cloud template: nested containers"
  https://www.figma.com/design/OEoN3K4GnszuNu7rSHqQ6N/linked-workspace-editor-UI?node-id=42-138
  (container rendering context for C1/C3; implemented)
- LW-UI-020 "Cloud template: element palette"
  https://www.figma.com/design/OEoN3K4GnszuNu7rSHqQ6N/linked-workspace-editor-UI?node-id=46-1528
  (Library panel frame; implemented; its evidence cites library.ts)
- LW-UI-022 "Proposal review panel"
  https://www.figma.com/design/OEoN3K4GnszuNu7rSHqQ6N/linked-workspace-editor-UI?node-id=74-3317
  (review panel the P1 preview extends; implemented)
- LW-UI-024 "Proposal review: new model and import"
  https://www.figma.com/design/OEoN3K4GnszuNu7rSHqQ6N/linked-workspace-editor-UI?node-id=91-2642
  (new-model/import variants; ready-for-dev)

Coverage gaps: no frame covers the bottom tool island (A1), the shared text-input
dialog (A2), or the proposal preview mode badge (B1). Per AGENTS.md, Figma writes and
"Ready for dev" statuses need the maintainer's explicit approval; the implementation
draws this UI without a ready frame only if the maintainer confirms (Open Question 1).

## Requirements

LW-FR-EDT-002, LW-FR-EDT-004, LW-FR-META-001, LW-FR-REV-002, LW-FR-REV-003,
LW-FR-REV-005, LW-FR-REV-006, LW-FR-RND-002, LW-FR-RND-010, LW-FR-RND-011,
LW-FR-AGT-005, LW-FR-AGT-010, LW-FR-AGT-012, LW-FR-AGT-016, LW-FR-AGT-017,
LW-FR-AGT-018, LW-FR-AGT-019, LW-FR-AGT-021, LW-FR-MDL-006, LW-NFR-A11Y-001,
LW-NFR-PERF-004, LW-NFR-TST-006. Several are partial or in tension - see "Requirement
text conflicts" above; the delta specs state the behaviour this change actually
delivers.

## Coordination

- **lw-chg-029-mcp-app-demo** (status proposed, not approved) also extends the MCP
  `capabilities` declaration in `apps/workspace/src/workspace/mcp.ts` (a `ui://`
  resource for MCP Apps). Decision D2 adds `resources`/`prompts` to the same block.
  The two are complementary (different resources) but edit the same lines: whichever
  proposal merges first, the other rebases. Flagged here so the maintainer can
  sequence them.
- **lw-chg-030-agent-panel-mcp-demo** (proposed) consumes `canvas_snapshot` /
  `canvas_act` / `proposal_list` as a client; Decisions E1-E3 change those tools' schemas and defaults, so its demo steps may need updating when it is implemented.

## Open Questions

1. No Figma frame exists for the P0 chrome fixes or the P1 preview badge. Does the
   maintainer approve implementing this UI without a ready frame (as done under the
   2026-12-06 standing permission), or should frames be drawn first?
2. The four requirement-text conflicts above: does the maintainer update the
   requirements repository texts in the same pass as the implementation PRs, or
   track that separately?
3. Decision B1 chose the badged main-canvas preview over a separate preview pane.
   Confirm, or ask for the pane variant before implementation starts.
4. Sequencing with lw-chg-029 (shared `mcp.ts` capabilities block): which proposal
   merges first?
5. P2 export-bounds change will move golden render fixtures; confirm the maintainer
   expects the refreshed goldens to be listed in the implementation PR (as done for
   lw-chg-032).
