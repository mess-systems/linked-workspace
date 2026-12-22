# Proposal: lw-chg-033-ui-proposal-preview-mcp-fixes

## Why

Dogfooding `main` after PR #124 (lw-chg-032) and testing end-to-end agent workflows over MCP surfaced three groups of problems that belong in one coordinated stabilization pass (issue #125, maintainer report of 2026-12-22): urgent UI regressions introduced by recent features, missing visual preview when reviewing agent proposals, PNG render bugs in headless/export output, and MCP protocol compatibility and ergonomics gaps that block standard clients.

**Before / after.** Before: the bottom tool island overflows and clips the Elbow/Straight control after the Profile selector was added, the new-time-layer dialog input is narrow and flush against the divider, Library items concatenate name/type/badge with no styling; reviewing a proposal shows only text counts on a blank or unchanged canvas and `render_png` cannot render a pending proposal; exported PNGs clip edge labels, force an empty bottom strip, truncate container headers and print a raw `props: N` line; standard MCP clients (2025-03-26) are rejected, `resources/list` and `prompts/list` answer -32601, error flags and proposal statuses are inconsistent, and `canvas_act` cannot edit view properties or containers. After: the chrome lays out cleanly at every viewport, a person sees a visual preview of any pending proposal before accepting, `render_png` renders pending proposals, PNG output auto-fits its content, and standard MCP clients connect, discover resources, and drive `canvas_act` with precise per-operation schemas and compact responses.

Size: L (five phases P0-P4, 19 acceptance scenarios, client UI + renderer + MCP server).

## What Changes

Ordered as phases P0-P4 in `tasks.md`:

1. **P0 - Urgent UI regressions (Track A).** The bottom tool island sizes to its contents and the Profile selector renders as one compact inline control on the same row as Elbow/Straight, with no clipping or overlap at any viewport. The shared text-input modal (new time layer id) gets a full-width input with clean separation from the action bar. The Library panel renders each item as a flex row: color dot, spaced name, human-readable type label (from the type catalog label, not the raw enum), right-aligned `in view` badge; the Cloud presets section is visually separated from the Model elements list; icon-pack source links wrap cleanly instead of breaking mid-word.

2. **P1 - Proposal visual preview and `render_png` for pending proposals (Track B.1).** Selecting a pending proposal in the review panel shows a read-only visual preview of the proposed diagram (badged preview mode on the main canvas, with a view switcher for multi-view proposals) plus a structured added/changed/removed list of elements, relations and views before accepting; deselecting restores the live canvas without touching the Yjs doc or the saved model. The MCP `render_png` tool accepts an optional `proposalId` and renders pending `model_create`, `import` and `operations` proposals (operations applied on a copy) across all views.

3. **P2 - Headless and export PNG render fixes (Track B.2).** Router label placement treats container frames as header-band-only (matching the interactive label placement) so edge labels stay anchored inside containers. Export layout bounds include routed edge polylines, manual waypoints and resolved label rects, and the hardcoded 800x600 floor is replaced by content bounds plus uniform padding (small minimum only for empty/tiny views). Container (`compositeSymbols`/`GROUPING`) headers wrap up to two lines instead of truncating on one. The raw `props: N` line is removed from node cards on both the interactive canvas and exported PNGs (maintainer decision recorded in the issue; properties remain inspectable in the Inspector).

4. **P3 - MCP protocol compatibility and consistency (Track C.1).** The initialize handshake accepts the standard revisions `2025-03-26`, `2025-06-18`, `2025-11-25` and `2026-07-28`; standard JSON-RPC clients without `params._meta` or custom headers connect, while existing 2026-07-28 envelope clients keep working unchanged. `resources/list`, `resources/read` and `prompts/list` are implemented (the archjson JSON Schema is exposed as a readable resource; `prompts/list` returns an empty list, never -32601). `validate_operations` sets `isError: true` on failure. Proposal status vocabulary is unified to `pending`/`accepted`/`rejected` across MCP tools and REST, and decided proposals always report `stale: false`.

5. **P4 - MCP ergonomics and `canvas_act` extensions (Track C.2).** `proposal_list` accepts an omitted `modelId` and then lists proposals across all models including pending `model_create` proposals (optional status filter). The `canvas_act`/`validate_operations` operation schema becomes a discriminated union so `tools/list` exposes each operation's exact required fields (e.g. `update_element.set`), with concise usage examples in tool descriptions. Both tools default to `includePreview: false` (compact counts and results; full model JSON preview only on explicit opt-in - maintainer decision recorded in the issue). New operations edit view properties (`edgeRouting`, name, description) and `compositeSymbols` (create/update/remove) without full-document `canvas_import`. `validate_operations` and `canvas_act(dryRun: true)` return structured layout warnings for overlapping nodes and clipped/colliding edge labels.

**BREAKING**:
- Proposal status vocabulary changes from `open` to `pending` in MCP `proposal_list`/`proposal_get` responses (REST and stored documents already use `pending`; clients comparing against `open` must update).
- `validate_operations` and `canvas_act` responses omit the full model `preview` by default; clients that relied on it must pass `includePreview: true`.

Out of scope (tracked separately on the roadmap, per the issue): strategic agent-memory features (As-Is/Transition/To-Be roadmaps, Options/Alternatives branching, ADR/Wiki CRUD, graph impact analysis, infrastructure drift detection, policy-as-code linter, deep-links to code). No Figma writes; no dependency changes.

Depends on (must be on `main` before this change starts): PR #124 (lw-chg-032) - merged. Coordination note: the still-open proposal lw-chg-029-mcp-app-demo also extends the MCP `capabilities` declaration in `apps/workspace/src/workspace/mcp.ts` (a `ui://` resource); whichever proposal merges first, the other rebases - see design.md.

## Capabilities

### New Capabilities

- `editor-chrome`: see `specs/editor-chrome/spec.md`: bottom tool island single-row layout with the profile selector, shared text-input modal styling, Library panel item layout and link wrapping (P0).

### Modified Capabilities

- `proposal-review`: visual (diagram) preview of a pending proposal in the review UI, with view switcher and structured change list (P1, AC-4, AC-5).
- `mcp-canvas-server`: `render_png` for pending proposals (P1, AC-6); MCP resources and prompts discovery incl. the archjson schema resource (P3, AC-12); `canvas_act` view-property and container edit operations (P4, AC-18); structured layout warnings in validation (P4, AC-19).
- `render-export-fidelity`: edge labels stay inside their container during routed placement (P2, AC-7); export bounds auto-fit content incl. routed edges and labels (P2, AC-8).
- `canvas-rendering`: container headers wrap instead of truncating (P2, AC-9); node cards no longer render the raw property-count line (P2, AC-10).
- `mcp-agent-ergonomics`: standard MCP client revisions connect without the custom envelope (P3, AC-11); consistent `isError` flag (P3, AC-13); unified proposal status vocabulary and `stale: false` for decided proposals (P3, AC-14); `proposal_list` without `modelId` (P4, AC-15); discriminated-union operation schemas in `tools/list` (P4, AC-16); compact `includePreview` response mode (P4, AC-17).

Delta specs use `## ADDED Requirements` only (repo practice); where new behaviour narrows an existing accepted requirement, the new requirement text says so explicitly and design.md records the conflict for the maintainer.

## Impact

See `design.md` and `tasks.md`. Key affected areas:

- `apps/workspace/public/index.html`, `apps/workspace/public/styles/app.css`: tool island, profile selector, modal input, Library panel styling (P0)
- `apps/workspace/src/client/ui/dialogs.ts`, `apps/workspace/src/client/library.ts`: modal and Library item construction (P0)
- `apps/workspace/src/client/proposals-ui.ts` + canvas integration: proposal visual preview (P1)
- `apps/workspace/src/workspace/mcp.ts`: handshake, capabilities, resources/prompts, `render_png`, `proposal_list`, operation schemas, `includePreview`, status mapping (P1, P3, P4)
- `apps/workspace/src/workspace/proposals.ts`: stale short-circuit for decided proposals (P3)
- `apps/workspace/src/workspace/canvas-ops.ts`: new view/composite operations (P4)
- `apps/workspace/src/workspace/layout-validation.ts`: edge-label warning codes (P4)
- `packages/arch-render/src/editor/edge-router.ts`: label placement vs container frames (P2)
- `packages/arch-render/src/editor/export.ts`: content-based export bounds (P2)
- `packages/arch-render/src/editor/nodes.ts`: container header wrapping, props line removal (P2)
- `schemas/archjson/1.json`: no format change expected; confirm during design
- Golden render fixtures under `tools/fixtures/`: refreshed via explicit script for the P2 export-bounds and node-card changes (listed in the implementation PR)
- REST proposal endpoints (status vocabulary unification, P3)

## Traceability

- Status: approved
- Requirements: LW-FR-EDT-002, LW-FR-EDT-004, LW-FR-META-001, LW-FR-REV-002, LW-FR-REV-003, LW-FR-REV-005, LW-FR-REV-006, LW-FR-RND-002, LW-FR-RND-010, LW-FR-RND-011, LW-FR-AGT-005, LW-FR-AGT-010, LW-FR-AGT-012, LW-FR-AGT-016, LW-FR-AGT-017, LW-FR-AGT-018, LW-FR-AGT-019, LW-FR-AGT-021, LW-FR-MDL-006, LW-NFR-A11Y-001, LW-NFR-PERF-004, LW-NFR-TST-006 (several are partial or in tension - see design.md "Requirement text conflicts")
- Design: LW-UI-019, LW-UI-020, LW-UI-022, LW-UI-024 (partial coverage; no frame exists for the bottom tool island or the text-input modal - see design.md)
- Milestone: none
- Issues: #125
- Approval: approved by the maintainer on 2026-12-22 (PR #126 merged; open questions resolved in chat: OK without Figma frames, issue decisions win on requirement conflicts, badged main-canvas preview confirmed, lw-chg-033 before lw-chg-029).
