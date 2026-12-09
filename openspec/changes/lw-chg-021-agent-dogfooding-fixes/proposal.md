# lw-chg-021: fix the friction an external agent hit while modelling linked-workspace itself

## Why

On 2026-12-09 an external agent (opencode, minimax-m4) was asked to build the as-is
architecture of linked-workspace inside a running stand, over MCP, and to record every
difficulty. It produced a model (52 elements, 102 relations, three populated views) as a
`model_create` proposal and a friction log with eleven findings, four of them verified
against the code by the reviewer before this proposal was written:

- F3 headless PNG renders Latin text as tofu: `registerRepositoryFonts`
  (`packages/arch-render/src/headless/render.ts:80-89`) registers every manifest subset under
  one family alias and `apps/workspace/public/fonts/fonts-manifest.json` lists Cyrillic
  subsets first, so `@napi-rs/canvas` resolves a subset without Latin glyphs. The repository
  language is English, so almost every exported PNG and proposal preview is unreadable.
- F4 export canvas bounds use the default node size (`packages/arch-render/src/editor/export.ts:29-30`),
  clipping wide nodes and `GROUPING` frames in exports and previews.
- F8 `proposal_list` / `proposal_get` resolve the model by id (`apps/workspace/src/workspace/mcp.ts:998-999`)
  and answer `MODEL_NOT_FOUND` for a `model_create` proposal's target id, while REST resolves it;
  an agent cannot read back its own proposal over MCP.
- F2 the HTTP MCP endpoint rejects an envelope-less `initialize` with
  `Unsupported protocol version: 2026-07-28` while listing the same version as supported
  (`legacy: 'reject'`, `apps/workspace/src/workspace/mcp.ts:1249`), so universal clients get a
  self-contradictory hint.

The remaining findings (F1 stale lazy-module graph after a merge kills MCP with a filesystem
path in the error; F5 `view.containers` never rendered; F6 edge labels pushed to `GROUPING`
borders; F7 `user_avatar` text clipping; F9 preview PNG base64 inside the tool text; F10 audit
log outside `DATA_DIR`; F11 preview stand data deleted on stop) are recorded with evidence in
the friction log and session export (see Traceability).

Dogfooding the product with a real external agent is the cheapest way to find these; fixing
them makes the agent path usable end-to-end and the exports trustworthy.

## What

Two capability deltas, one change:

- `render-export-fidelity`: Latin glyphs render (F3); export bounds respect node sizes (F4);
  `view.containers` render as frames through the `GROUPING` code path (F5, maintainer decision
  D10 of 2026-12-10); edge labels inside a `GROUPING` frame stay inside it (F6); `user_avatar`
  text layout does not clip (F7).
- `mcp-agent-ergonomics`: stale lazy-module graph fails readiness and answers a structured
  `503 MCP_UNAVAILABLE` without filesystem paths (F1); envelope-less `initialize` gets an
  actionable message while the legacy era stays unsupported - no legacy, no backward
  compatibility (F2, maintainer decision D11 of 2026-12-10); `proposal_list`/`proposal_get`
  resolve `model_create` by target id (F8); preview PNG leaves the tool text (image block or
  structured-only plus a short summary) (F9); audit log lives in `DATA_DIR` for both transports
  (F10); preview stand warns about its temporary data and can keep it (F11).

No new runtime dependency. No change to the proposal lifecycle: agents still only propose.

## Impact

- `packages/arch-render/src/headless/render.ts`, `packages/arch-render/src/editor/export.ts`,
  `packages/arch-render/src/editor/edges.ts`, the avatar shape layout, and the containers
  rendering decision.
- `apps/workspace/src/workspace/mcp.ts` (proposal read-back, initialize error, preview payload),
  `apps/workspace/src/main.ts` (readiness probe, `/mcp` import error shape, audit path),
  `scripts/preview.ts` (keep-data flag and stop reminder), `docs/deployment.md`,
  README "Connect an agent (MCP)".
- Tests: one titled acceptance test per AC, plus regression tests using the friction-log
  evidence models (Latin-only labels, wide nodes, frames with labelled edges, avatars).

## Traceability

- Requirements: LW-FR-AGT-002, LW-FR-AGT-005, LW-FR-AGT-006, LW-FR-RND-001, LW-FR-RND-002,
  LW-FR-AUD-001, LW-FR-AUD-004 (existing IDs in mess-systems/requirements; the newer
  AGT-010..021 IDs referenced by earlier changes are still pending filing there - known lag).
- Issues: #74 (evidence PNGs from lw-agent-findings/evidence/ attach there).
- Design: no Figma frame needed (behaviour and export fidelity, no new UI surface).
- Evidence (outside the repository, maintainer-local, attached to the issue at approval):
  the sibling directory `lw-agent-findings/` of this repository - `FRICTION-LOG.md`,
  `evidence/*.png`, `tools/` (build-model, layout-check, render-views, lw-mcp, crop) - and the
  opencode session export `opencode_session` in the workspace parent directory.
- Reviewer verification of F2/F3/F4/F8 against `main` at b5d63e5: confirmed (file:line above).

## Status

approved
approved_by: Pavel
approved_at: 2026-12-10
approved_via: chat
Approval: maintainer explicit yes in chat on 2026-12-10 («я даю свой approval»), after decisions D10/D11.
