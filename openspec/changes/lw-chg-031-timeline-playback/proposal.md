# lw-chg-031: an interactive timeline that plays a diagram through its ArchJSON time layers

## Why

Ground: maintainer feedback in issue #115, inspired by the interactive FIG. 01 of the public
blog post "Hydra: Multi-Agent RL for Research" (link in issue #115): step back, play and step
forward buttons and a time slider update the picture in sync. linked-workspace already stores
evolution as ArchJSON time layers and composes any layer into a full diagram, but a person can
only jump to one layer at a time through the Layer menu, and only with write access; there is
no play, no step buttons and no slider, and a read-only viewer cannot move through the
evolution at all.

Before / after: today a person with write access clicks a layer button in the Layer menu to
jump to one composed state and a read-only viewer cannot change the shown layer; after this
change any viewer, including read-only sessions and the public demo, can play, pause, step
back or forward, or drag a time slider through the baseline and each playable time layer in
order, seeing the whole diagram and what changed at every step, while playback writes nothing.

Size: M. Client-only work: a local playback state, the timeline bar with controls, a per-step
change summary reusing the existing lineage and visuals, keyboard access, three locales and
e2e. No schema, server or render-pipeline change.

This is a proposal only. It is not implemented by this change. Only the maintainer approves or
rejects it.

## What Changes

This change adds only this proposal. If approved, it implements the timeline and playback.

**What exists today (checked on main at 10017f5):**

- Time layers in the schema: `schemas/archjson/1.json` (`timeLayers`, `timeLayer` with `id`,
  `label`, `orderIndex`, optional `visible`, `elementDeltas`, `relationDeltas`, `viewPatches`).
  Delta semantics: `docs/ARCH-DIAGRAM-MODEL-FOR-AI.md`, section "Time layers (evolution)".
  Fixture: `tools/fixtures/arch-diagram/time-layers.archjson` (baseline, layer `2026-q3`,
  layer `2027`).
- Composition: `composeTimeLayeredProject` and `sortTimeLayers` in
  `packages/arch-core/src/schema/compose-time-layers.ts` build the state up to an active layer
  and keep lineage (`inherited`, `added`, `modified`, `deprecated`); the stack already skips
  layers with `visible: false` and ids in `skipLayerIds`.
  `resolveRenderModelWithTimeLayers` in `packages/arch-render/src/editor/time-layer-resolve.ts`
  maps lineage to `timeLayerVisual` (inherited muted, added and modified emphasis, deprecated
  distinct style). The CLI renders one layer with `--time-layer` and `--skip-time-layer`
  (`packages/arch-cli/src/commands/render-fixture.ts`).
- UI: the Layer menu in the tool island (`apps/workspace/src/client/viewbar.ts`,
  `renderTimeLayerBar`) shows one button per time layer plus `base`, on/off and delete
  buttons, and a compare mode with a text summary (`compare-output`). Selecting a layer calls
  `setActiveTimeLayerId` on the shared Y.Doc and requires write access (`requireWriteAccess`).
  The active view, by contrast, is per-client local state. There is no play, no step buttons
  and no slider.
- Requirements: `mess-systems/requirements@f605d1a`, `requirements/linked-workspace/`, defines
  time layers (LW-FR-MDL-005, LW-FR-EDT-001, LW-FR-DAT-001), the keyboard shortcut registry
  (LW-FR-EDT-003) and read-only mode (LW-FR-EDT-009). No requirement asks for playback or a
  timeline. `docs/design/index.yaml` on main has no timeline entry (it ends at LW-UI-034);
  this change adds the LW-UI-035 entry with status in-review. The design LW-UI-035 exists in
  Figma with status in-review.

**New behaviour if approved:**

- Steps come only from the ArchJSON time layers: the baseline first, then each time layer in
  `orderIndex` order (ties by id, as `sortTimeLayers` does today). A layer with
  `visible: false` and a layer listed in `skipLayerIds` is skipped during playback; the step
  counter counts only the steps that are played. On the fixture with both layers visible the
  steps are Base, 3Q2026, 2027; with `2027` hidden the steps are Base, 3Q2026 and the counter
  shows two steps.
- Each step shows the whole diagram at that step, composed up to that layer with the existing
  composer and resolver, and what changed in that step: added, changed, removed and deprecated
  objects. The per-step change list is derived from the layer's own deltas (the composed
  lineage is cumulative, and a removed object leaves no lineage entry), while the existing
  `timeLayerVisual` emphasis keeps showing the cumulative state. Existing lineage and visuals
  are reused; no new render pipeline.
- Playback controls in a timeline bar: play/pause, step back, step forward, a time slider over
  the played steps, and a current step label (step position and layer label, Base for the
  baseline). Keyboard access: every control is focusable and operable from the keyboard, the
  slider moves with arrow keys, and playback shortcuts enter the one shortcut registry
  (LW-FR-EDT-003). Play advances one step at a time and stops at the last step; tempo and
  looping are open questions.
- Playback is per-client local state, like the active view: it never calls
  `setActiveTimeLayerId`, writes nothing to the shared Y.Doc and changes no file. Read-only
  viewers can play the timeline locally (maintainer decision in issue #115); the existing
  write-gated layer selection in the Layer menu is unchanged. The public demo
  (lw-chg-019-public-demo-cloudflare, in flight) gets the same local playback; its session
  policy stays with that change.
- A model without time layers shows no timeline bar; the diagram works as today.
- Placement: the timeline bar sits at the bottom of the canvas, directly above the tool
  island (`#tool-island`, the floating bottom-center toolbar in `#canvas-container`).
- Visual style: the mess.systems brand. Paper background `#FAF9F6`, graphite text `#1F2328`,
  one signal red `#E5482D` accent, for example the current step on the slider; IBM Plex Sans
  and IBM Plex Mono. Colours come from the existing tokens (`--bg-canvas`, `--text-primary`,
  `--brand-signal`, `--font-sans`, `--font-mono` in
  `apps/workspace/public/styles/brand-tokens.css`), so light and dark themes work as elsewhere
  in the product. Strings in en, ru and zh-CN through the i18n catalogs; `data-testid` hooks
  and e2e through `forEachViewport` per the UI checklist.
- Design: Figma frame LW-UI-035 in the linked-workspace file
  (https://www.figma.com/design/OEoN3K4GnszuNu7rSHqQ6N/linked-workspace-editor-UI?node-id=126-3262),
  status in-review, waiting for the maintainer's review. The index entry in
  `docs/design/index.yaml` is added by this change on the maintainer's instruction of
  2026-12-17; the Figma review of the frame stays with the maintainer.

**Out of scope (later stages or other changes):**

- Editing time layers from the timeline.
- Playing back the history of accepted agent proposals stored under
  `<archjsonDir>/.proposals/<modelId>/<id>.json`, the partially accepted case, and save
  history in `.history/<modelId>/` as a source of steps.
- The MCP app demo (issue #114, lw-chg-029 and lw-chg-030).
- Changing the requirements repository or any requirement status.

## Capabilities

### New Capabilities

`time-layer-timeline` (playback over the ArchJSON time layers: the played step sequence, the
timeline controls, the per-step change summary, and the local no-write behaviour in every
session mode). After the maintainer approved the change by merging PR #117 on 2026-12-17,
`specs/time-layer-timeline/spec.md` holds the acceptance scenarios and `skip_specs` was
removed from `.openspec.yaml` because it conflicts with spec files.

### Modified Capabilities

None. Playback reuses the accepted rendering behaviour (`canvas-rendering`) and adds a read
action, so the read-only requirements (`editor-read-only-mode`, LW-FR-EDT-009) do not change:
playback is not a write action.

## Impact

- This proposal: files under `openspec/changes/lw-chg-031-timeline-playback/`, the
  `docs/design/index.yaml` entry LW-UI-035 (maintainer instruction of 2026-12-17), and the
  regenerated `docs/plan/NEXT.md` that AGENTS.md requires after a Traceability or design-index
  edit.
- If approved: `apps/workspace/src/client` (a timeline module with local playback state,
  wiring into the canvas render path and the shortcut registry),
  `apps/workspace/public/index.html` and styles (the bar above the tool island), the i18n
  catalogs, and e2e tests. `packages/arch-core` and `packages/arch-render` are reused
  unchanged; no schema, fixture, server or CLI change; no new dependency is expected.
- Requirement gap: no requirement in `mess-systems/requirements@f605d1a` covers playback or a
  timeline. New requirement ids must come from the maintainer before implementation; this
  change creates no requirements and raises no requirement status.
- Deduplication: no open change, archived change, accepted spec, open issue or remote branch
  covers timeline playback over time layers. The open changes (019 public demo, 028
  blueprints/skills/memory, 029/030 MCP demo) touch other surfaces.

## Traceability

- Status: approved
- Approval: approved by the maintainer by merging PR #117 on 2026-12-17; LW-UI-035 set to Ready for dev in Figma by the maintainer (issue #118).
- Requirements: LW-FR-MDL-005, LW-FR-EDT-001, LW-FR-DAT-001, LW-FR-EDT-003, LW-FR-EDT-009
- Design: LW-UI-035 (Ready for dev in Figma, node 126-3262; indexed in docs/design/index.yaml)
- Milestone: none
- Issues: #115, #118

## Open Questions

1. Requirement ids for timeline playback do not exist yet; which new LW-FR ids the maintainer
   adds, and which of them LW-UI-035 maps to in `docs/design/index.yaml`.
2. Interaction with the shared active layer: playback is local and writes nothing (decided).
   Whether playback starts at Base or at the shared active layer, whether the canvas returns
   to the shared active layer when the timeline is closed, and what happens to playback when
   a writer selects a layer in the Layer menu mid-play.
3. Tempo and end behaviour: the interval between steps (one second per step is the starting
   proposal), whether play loops or stops at the last step (stopping is the starting
   proposal), and whether a speed control is ever wanted.
4. Which playback shortcuts enter the registry (LW-FR-EDT-003) without colliding with the
   existing canvas bindings, and which keys the slider uses when focused.
5. Where the per-step change summary lives (a text line in the bar, as `compare-output` does
   today, or a popover) and whether position-only `viewPatches` count as changed.
6. Small viewports: how the bar shares the bottom edge with the tool island and the minimap
   at 1024x640 and 1280x557, and whether it collapses.
7. The skip set: the client today derives `skipLayerIds` from `visible: false` only; whether
   an explicit per-user skip list is ever wanted (the CLI has `--skip-time-layer`, the UI has
   only on/off).