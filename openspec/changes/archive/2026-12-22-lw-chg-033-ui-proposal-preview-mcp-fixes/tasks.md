# Tasks: lw-chg-033-ui-proposal-preview-mcp-fixes

Depends on: PR #124 (lw-chg-032) merged; `origin/main` at or past `f807d94`.
Start only after the maintainer approves this proposal (merge of the proposal PR).
Implementation happens in fresh worktrees from `origin/main`, per the issue's
two-stage workflow: phased PRs, one cohesive PR per phase group (`P0-P2` and `P3-P4`
are the issue's suggested grouping).

Order: P0, P1, P2, P3, P4. P1 needs the server preview resolution (design B2) before
the UI preview (B1) and render_png (B3). P2 is independent of P1. P3 and P4 both touch
`apps/workspace/src/workspace/mcp.ts` and should be sequenced to avoid conflicts
(P3 first). Each phase is independently reviewable, ends with green `bun run verify`
and `bun run test:e2e` for its own scenarios, and is one or more commits. Every
scenario has a unit or e2e test whose title carries
`[lw-chg-033-ui-proposal-preview-mcp-fixes/AC-n]`. UI work follows
`.agents/skills/implement-change/references/ui-checklist.md`: strings in all three
locales, colours from tokens, keyboard access, `data-testid`, e2e through
`forEachViewport`.

## P0. Editor chrome layout regressions (Track A)

No behaviour change beyond layout; CSS and item-construction only.

- [ ] 0.1 Tool island sizes to contents: `width: auto; max-width: calc(100% - 32px); min-height: var(--island-h)`, `flex-wrap: nowrap` in `apps/workspace/public/styles/app.css`; style `.viewbar-profile` + `#profile-select` as one compact inline-flex control matching `.seg` height and typography. E2e through `forEachViewport` (1280x720, 1024x640, 1280x557): Elbow, Straight and the profile selector on one row, no clipping or overlap (supports AC-1).
- [ ] 0.2 Shared modal form styling: `.modal input[type="text"]` / `#text-modal-input` full width with bottom margin; `.modal .btn-group` clean separation from body content, in `app.css`. E2e: open the new-time-layer dialog, assert input width and gap above the action bar (supports AC-2).
- [ ] 0.3 Library panel: `.lib-item` flex row with gap (dot, name, muted human-readable type label via the type catalog `meta.label` instead of the raw enum in `apps/workspace/src/client/library.ts`, right-aligned `in view` badge); style `.library-group-label`; separate the Cloud presets section (with nesting-rules note) from the Model elements list; `.library-pack-source` switches to `overflow-wrap: anywhere`. New locale keys in en, ru, zh-CN for any new visible strings. E2e through `forEachViewport` (supports AC-3).
- [ ] 0.4 `bun run verify`, `bun run test:e2e` pass. No golden images change in this phase.

## P1. Proposal visual preview and render_png for pending proposals (Track B.1)

Needs: design decisions B1-B4 settled (Open Question 3 confirmed).

- [ ] 1.1 Server preview resolution: endpoint (or shared server function) that resolves the proposed `ArchProject` for a proposal id - `model_create`/`import` from the stored proposal document, `operations` via `applyOperations` on a copy - plus the proposal's view list. Unit tests for all three proposal kinds (supports AC-4, AC-6).
- [ ] 1.2 UI preview: selecting a pending proposal renders the resolved project read-only on the main canvas in a badged "Proposal preview" mode with a view switcher for multi-view proposals; deselecting or closing restores the live view without touching the Yjs doc or saved model. New locale keys in en, ru, zh-CN. E2e through `forEachViewport` for a `model_create`, an `import` and an `operations` proposal (supports AC-4, AC-5).
- [ ] 1.3 Structured change list: added/changed/removed elements, relations and views with names and type-catalog labels shown before Accept (operations proposals keep their per-operation rows, gaining readable names) (supports AC-4).
- [ ] 1.4 MCP `render_png` gains optional `proposalId`: resolves per 1.1, applies operations on a copy, renders the requested view (default first). Unit tests: pending `model_create` (model does not exist yet), pending `canvas_act`/`canvas_import` proposals, every view (supports AC-6).
- [ ] 1.5 `bun run verify`, `bun run test:e2e` pass.

## P2. Headless and export PNG render fixes (Track B.2)

Independent of P1. Golden fixtures refreshed only through the explicit golden script; list every refreshed image in the PR.

- [ ] 2.1 Extract the GROUPING header-band height into one shared constant used by `edge-label.ts` and `edge-router.ts`; `placeLabel` (`packages/arch-render/src/editor/edge-router.ts`) treats frames as header-band + border strokes only, tightens the fallback ring, keeps labels anchored near their edge. Unit tests: labels of edges inside containers stay inside and beside their edge (supports AC-7).
- [ ] 2.2 `computeDiagramExportLayout` (`packages/arch-render/src/editor/export.ts`) includes routed polylines (`edge.routed`), manual waypoints and resolved label rects in bounds; removes the 800x600 floor; content bounds + uniform padding with a 320x200 minimum only for empty/tiny views. Unit tests plus refreshed golden fixtures via the explicit script (supports AC-8).
- [ ] 2.3 Container headers wrap onto up to two lines (`layoutWrappedText` maxLines 2 for GROUPING) with the header band growing via the shared constant from 2.1; ordinary node titles unchanged. Unit + golden tests (supports AC-9).
- [ ] 2.4 Remove the raw `props: N` line from node cards (`packages/arch-render/src/editor/nodes.ts`) on canvas and export; properties remain in the Inspector. Unit + golden tests (supports AC-10).
- [ ] 2.5 `bun run verify`, `bun run test:e2e` pass; refreshed goldens listed in the PR.

## P3. MCP protocol compatibility and consistency (Track C.1)

Touches `apps/workspace/src/workspace/mcp.ts` and `proposals.ts`; sequence before P4 (same files).

- [ ] 3.1 Handshake: accept revisions 2025-03-26, 2025-06-18, 2025-11-25, 2026-07-28; standard JSON-RPC clients without `params._meta` or custom headers complete initialize and can call tools; existing 2026-07-28 envelope clients unchanged; malformed JSON-RPC keeps the actionable structured error. Unit tests per revision and for the envelope-less standard client (supports AC-11).
- [ ] 3.2 Resources and prompts: declare `resources` + `prompts` capabilities; `resources/list` returns the archjson schema resource, `resources/read` returns the published JSON Schema, `prompts/list` returns `{ prompts: [] }` (never -32601). Unit tests (supports AC-12).
- [ ] 3.3 `handleValidateOperations` sets `isError: true` whenever `ok === false`. Unit test (supports AC-13).
- [ ] 3.4 Status vocabulary unification: `pending`/`accepted`/`rejected` across `model_create`, `canvas_act`, `canvas_import`, `proposal_list`, `proposal_get` and REST (remove the `pending`->`open` mapping); `isProposalStale`/`isModelCreateProposalStale` short-circuit to `false` when `status !== 'pending'`. Unit tests across MCP and REST; update existing tests that asserted `open` (supports AC-14). BREAKING: note in the PR.
- [ ] 3.5 `bun run verify`, `bun run test:e2e` pass.

## P4. MCP ergonomics and canvas_act extensions (Track C.2)

Needs: P3 (same files).

- [ ] 4.1 `proposal_list` accepts an omitted `modelId`: lists proposals across all models plus pending `model_create` proposals; optional `status` filter. Unit tests (supports AC-15).
- [ ] 4.2 Discriminated-union operation schema (`z.discriminatedUnion('op', ...)`) shared by `canvas_act` and `validate_operations`; `tools/list` exposes per-operation required fields (notably `update_element.set`); concise usage examples in tool descriptions. Unit tests on the published JSON Schema (supports AC-16).
- [ ] 4.3 `includePreview?: boolean` default `false` on both tools: compact response (results, warnings, conflicts, counts) without the full model JSON; full preview only when explicitly true. Unit tests; update existing tests that relied on the default preview. BREAKING: note in the PR (supports AC-17).
- [ ] 4.4 New operations in `canvas-ops.ts`: `update_view` (`edgeRouting`, `name`, `description`) and `upsert_composite`/`remove_composite` (domain label, bounds, member refs), through the normal proposal flow. Unit tests incl. dry-run (supports AC-18).
- [ ] 4.5 Edge-label layout warnings in `layout-validation.ts` (new codes, e.g. LABEL_CLIPPED, LABEL_COLLISION) flowing into `validate_operations` and `canvas_act(dryRun: true)` responses. Unit tests: overlapping nodes and clipped/colliding labels produce structured warnings (supports AC-19).
- [ ] 4.6 `bun run verify`, `bun run test:e2e` pass.

## Close-out (final implementation PR)

- [ ] C.1 Every scenario AC-1..AC-19 has a test whose title carries `[lw-chg-033-ui-proposal-preview-mcp-fixes/AC-n]`; the scoped coverage gate is green.
- [ ] C.2 `bun run verify`, `bun run test:e2e`, `bun run check:all` pass; `scripts/check-forbidden.sh` clean.
- [ ] C.3 AGENT-REPORT written from `.github/pull_request_template.md`, pasted as the PR body; refreshed golden images listed; the two BREAKING changes called out.
- [ ] C.4 Mark the change done, archive with `npx @fission-ai/openspec@2.3.0 archive lw-chg-033-ui-proposal-preview-mcp-fixes --yes` (run from outside the repo root or a global install), regenerate `docs/plan/NEXT.md` with `bun run plan:next`, commit together; the final PR names `Closes #125`.
