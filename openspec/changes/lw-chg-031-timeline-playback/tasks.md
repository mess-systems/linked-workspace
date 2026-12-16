# Tasks: lw-chg-031 interactive timeline over ArchJSON time layers

## 1. Approval gate (issue #118, before product code)

- [ ] 1.1 Record the maintainer approval: `proposal.md` Status `approved` plus the Approval line (merge of PR #117 on 2026-12-17), Issues `#115, #118`; `docs/design/index.yaml` LW-UI-035 `status: ready-for-dev` (mirrors the maintainer's Figma status; `figma_dev_status` untouched); remove `skip_specs: true` from `.openspec.yaml`; add `design.md`, `tasks.md` and the delta spec `specs/time-layer-timeline/spec.md`.
- [ ] 1.2 Run `bun run plan:next`, commit `docs/plan/NEXT.md`, confirm lw-chg-031 is under "Ready to implement" before any product code.

## 2. Pure playback logic (client, no DOM, no Y.Doc)

- [ ] 2.1 `timeline-playback.ts`: played-step derivation (Base first, then `sortTimeLayers` order with ties by id, skipping `visible: false` and `skipLayerIds`), local playback state (step index, playing, lens active), clamped step back / forward / go-to, play tick that stops at the last step. Unit tests: AC-1, AC-2, AC-3, AC-4, AC-7 (purity: the module never imports or calls `setActiveTimeLayerId`).
- [ ] 2.2 Per-step change summary derivation from the layer's own deltas (add / patch / remove / deprecate, viewPatches count as changed), names from the composed previous step, Base step empty. Unit tests: AC-6 (derivation part).

## 3. Shortcut registry (LW-FR-EDT-003)

- [ ] 3.1 `ui/shortcuts.ts`: rows `P` play/pause, `,` step back, `.` step forward (group `view`), `matchShortcut` cases, no collision with existing bindings. Unit tests: AC-11 (registry part).

## 4. Timeline bar UI and wiring

- [ ] 4.1 `index.html` `#timeline-bar` above `#tool-island`; `app.css` bar styles and `.badge.deprecated` variant (tokens only, light and dark); `timeline.*` keys in en, ru, zh-CN catalogs in the same commit.
- [ ] 4.2 `timeline.ts` `installTimeline(collab)`: controls (play/pause, step back, step forward, slider, step label), keyboard hint, per-step summary row with the Badge Deprecated variant, 1 s play timer, lens spec override through the existing composer and resolver; `context.ts` members; `collab-app.ts` install, diagram-subscription override, time-layer reconciliation, lens exit on shared active-layer change and on Escape, keydown dispatch. Bar hidden for a model without time layers.

## 5. e2e

- [ ] 5.1 `lw-chg-031-timeline.spec.ts`: AC-1, AC-2 (visible and hidden layers, counter), AC-3 (play, pause, stop at last step), AC-4 (back, forward, slider), AC-5 (whole diagram per step, cumulative emphasis), AC-6 (summary and Deprecated badge), AC-7 (editor session: no `setActiveTimeLayerId`, no Y.Doc write, no file change), AC-8 (read-only session plays locally), AC-9 (no bar without time layers), AC-10 (placement above the tool island, no overlap with island or minimap, through `forEachViewport`), AC-11 (keyboard: shortcuts, focused slider arrows, focusable controls, hint), AC-12 (light and dark), AC-13 (en, ru, zh-CN). Screenshots per viewport, theme and language into the gitignored `artifacts/`.

## 6. Gates

- [ ] 6.1 `bun run verify`, `bun run test:e2e`, `bun run check:all`, `bun run check:acceptance`, `bun run check:plan`, `bun run check:clean-tree`, coverage gate `bun tools/pipeline-checks/bin/pipeline-checks.ts coverage --change lw-chg-031-timeline-playback`, `npx @fission-ai/openspec@2.3.0 validate --all --strict`; production bundle has no `__lw*` hook except `__lwCanvasSynced`.

## 7. Close-out (same pull request)

- [ ] 7.1 Tick finished items; LW-UI-035 `status: implemented` with evidence paths (or keep the status and list the differences); `proposal.md` Status `done`; `npx @fission-ai/openspec@2.3.0 archive lw-chg-031-timeline-playback --yes`; `bun run plan:next`; commit the archive move, updated specs and `docs/plan/NEXT.md` together.
- [ ] 7.2 Pull request description draft per `.github/pull_request_template.md` (Issue lines `Closes #118`, `Refs #115`), frame comparison rows, screenshots list, decisions for the open questions; git bundle; report. No push, no PR, no issue comments (issue #118 constraint).