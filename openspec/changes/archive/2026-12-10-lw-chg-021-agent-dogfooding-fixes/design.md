# Design: lw-chg-021 agent dogfooding fixes

## Context

An external agent modelled linked-workspace itself over MCP on a long-running stand and
recorded eleven frictions (F1-F11) with PNG evidence and a session export. Four were verified
against the code by the reviewer (F2, F3, F4, F8); the rest are consistent with the cited code
paths. This change fixes them without touching the proposal lifecycle.

## Decisions

- D1 (F3): give each font subset its own family alias and build a fallback stack by
  unicode-range, mirroring browser `@font-face`; a Latin-first manifest order is only a
  stopgap and is rejected because it breaks Cyrillic-first models. Test asserts glyph coverage
  for both scripts, not just "no exception".
- D2 (F4): compute export bounds from actual node sizes and frame extents; keep the 40 px
  padding. Regression model: wide node + tall node + right/bottom frame.
- D3 (F6): exclude `GROUPING` boxes from the edge-label push-away, except the frame's title
  band; labels of edges whose endpoints are inside the frame stay inside it.
- D4 (F7): avatar title below the circle, description inside with horizontal padding; geometry
  assertion pins non-overlap.
- D5 (F1): readiness probe imports the lazily loaded MCP module graph; `/mcp` catches import
  errors and answers `503 MCP_UNAVAILABLE` with a restart hint and no paths; preview prints its
  start commit and warns on HEAD drift.
- D6 (F8): reuse the REST resolution rule for `model_create` target ids in `proposal_list` /
  `proposal_get`; keep principal scoping and stale computation from lw-chg-012/014/016.
- D7 (F9): preview as an image content block plus a short text summary; `structuredContent`
  keeps the base64 for clients that want it. Text bound pinned by test.
- D8 (F10): audit log path = `<DATA_DIR>/.audit/audit.jsonl` for HTTP and stdio; deployment docs
  updated in the same commit.
- D9 (F11): `bun run preview --keep-data` preserves the copy and prints its path; stop always
  reminds where the data lived.

## Decisions (maintainer, 2026-12-10)

- D10 (Q1, F5): render `view.containers` as frames, reusing the `GROUPING` frame drawing.
  The schema and the renderer must not disagree; documenting invisibility was rejected.
- D11 (Q2, F2): keep the legacy era rejected, with an actionable message and a README client
  requirement. Standing maintainer principle: **no legacy, no backward compatibility, no cruft**
  in this project - serving the legacy era or auto-accepting envelope-less requests is out of
  scope permanently, not deferred.
- D12 (Q3, closed 2026-12-10): issue #74 filed; requirement IDs referenced are the existing
  LW-FR-AGT-002/005/006, LW-FR-RND-001/002, LW-FR-AUD-001/004. Evidence PNGs from
  `lw-agent-findings/evidence/` attach to #74 (they stay outside the repository). Milestone for
  the change is unset: naming the next milestone is a maintainer decision.

## Risks

- Font fallback changes affect every export; the glyph-coverage test plus the existing render
  fixtures guard regressions.
- Edge-label placement changes affect the conformance fixture of lw-chg-017; update the golden
  PNG in the same PR with a visible diff review.
- Readiness probe importing MCP modules adds startup cost; measure and keep it bounded.

## Evidence

- Friction log: sibling directory `lw-agent-findings/` of this repository, `FRICTION-LOG.md`
- PNG evidence: `lw-agent-findings/evidence/` (tofu, export clip, avatar clip, latin-first)
- Session export: `opencode_session` in the workspace parent directory
- Agent tooling: `lw-agent-findings/tools/` (build-model, layout-check, render-views, lw-mcp, crop)
- All of the above stay outside the repository; attach the PNGs to the issue at approval.
