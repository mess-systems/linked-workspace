# Design: lw-chg-031 timeline playback

Implementation design of the approved proposal (maintainer merged PR #117 on 2026-12-17,
LW-UI-035 Ready for dev in Figma). The maintainer decisions in issue #118 settle the
behaviour; this file records the choices for the proposal's open questions and the module
layout. Decisions that the spec does not cover are also recorded in `DECISIONS-NIGHT.md` (#53).

## Open questions, settled

### 1. Requirement ids

No new requirement ids are created and no requirement status is raised (issue #118).
The change references the existing ids LW-FR-MDL-005 (time layers in the model),
LW-FR-EDT-001 (layer composition in the editor), LW-FR-DAT-001 (ArchJSON persistence),
LW-FR-EDT-003 (one shortcut registry) and LW-FR-EDT-009 (read-only mode). No OpenFastTrace
markers are added: no requirement template file exists for playback, and the client code
carries no markers today.

### 2. Interaction with the shared active layer

Playback is per-client local state, like the active view (`local-view.ts`). It never calls
`setActiveTimeLayerId`, writes nothing to the shared Y.Doc and changes no file.

- The timeline bar is visible whenever the model has at least one time layer. A model
  without time layers shows no bar and works as today.
- The playback lens (the local composed view of a step) activates on the first control
  interaction: play, step back, step forward, slider input or a playback shortcut.
  The playback cursor starts at Base (step 1): play and step back activate the lens at
  Base, step forward from the ready state advances to the second step, and the slider
  goes to the chosen step. This is the simplest behaviour that never writes.
- Escape exits the playback lens: the canvas returns to the shared active layer state
  (which was never changed) and the bar resets to step 1. This is the "closing the
  timeline" behaviour; the bar itself stays visible while the model has time layers.
- When the shared `activeTimeLayerId` changes (a writer selects a layer in the Layer
  menu), the playback lens exits on every client and the canvas follows the shared
  state. The write-gated Layer menu behaviour is unchanged.
- While the lens is active, the compare underlay and position ghosts are suppressed:
  they belong to the shared active layer's compare mode. The cumulative
  `timeLayerVisual` emphasis (inherited muted, added/modified emphasis, deprecated
  distinct) keeps showing the composed state at the current step.
- Canvas edits still target the shared active layer, exactly as today; the timeline is
  a read-only lens over the evolution and never redirects a write.

### 3. Tempo and end

One second (1000 ms) per step, the proposal's starting value. Play advances one step at
a time and stops at the last step: the playing flag clears, the lens stays on the last
step. No speed control, no looping.

### 4. Shortcuts

Registered in the one shortcut registry (`ui/shortcuts.ts`, LW-FR-EDT-003), group `view`:

- `P`: play / pause.
- `,` (Comma): step back.
- `.` (Period): step forward.

None of these collides with an existing `matchShortcut` binding (checked against the
registry and the canvas keydown handler). The slider is a native `input[type=range]`:
when focused it moves with the arrow keys (the global canvas keydown handler ignores
events from input fields, so the native behaviour applies). Every control is a focusable
button with an `aria-label`, a `data-i18n-title` tooltip and a stable `data-testid`.
The keyboard hint in the bar follows frame 126:3262 (see "Frame access" below).
Playback shortcuts are read actions: they work in read-only sessions and are not in
`WRITE_SHORTCUTS`. When the bar is hidden (no time layers) they do nothing.

### 5. Per-step change summary

The summary of a step comes from that layer's own deltas, not from the cumulative
lineage (a removed object leaves no lineage entry):

- `elementDeltas` / `relationDeltas` with op `add` count as added, `patch` as changed,
  `remove` as removed, `deprecate` as deprecated.
- `viewPatches` count as changed for the patched element (a position-only move is a
  change a viewer sees). This settles the proposal's open sub-question.
- Object names resolve from the composed state up to the previous played step; for an
  `add` delta the name comes from the delta payload. The Base step has no changes and
  shows the baseline caption.
- Deprecated objects render with the existing Badge component in its Deprecated variant
  (Figma node 135:5006, `Badge Kind=Deprecated`): the `.badge` element with a
  `deprecated` variant class, not a separate badge drawing.
- Placement follows frame 138:5360 (see "Frame access" below): a caption row inside the
  timeline bar, under the controls row.

### 6. Small viewports

The bar sits at the bottom of the canvas, directly above the tool island:
`bottom: calc(16px + var(--island-h) + 8px)`, horizontally centered like the island.
Its width is capped so it never overlaps the tool island, the minimap (bottom-right,
180x120) or the zoom block (bottom-left, 165x41) at 1280x720, 1024x640 and 1280x557.
The e2e suite asserts the bounding boxes at all three viewports through
`forEachViewport`. The bar does not collapse; the summary row wraps and the controls
stay reachable.

### 7. Skip set

No per-user skip list. A layer is skipped during playback when `visible: false` or its
id is in `skipLayerIds`, exactly as the client derives the set today (the composer
already applies both). The step counter counts only played steps: on
`tools/fixtures/arch-diagram/time-layers.archjson` with both layers visible the steps
are Base, 3Q2026, 2027; with `2027` hidden the steps are Base, 3Q2026 and the counter
shows two steps.

## Module layout

Client-only, no schema, server, fixture, CLI or render-pipeline change;
`packages/arch-core` and `packages/arch-render` are reused unchanged; no new dependency.

- `apps/workspace/src/client/timeline-playback.ts`: pure logic, unit-testable without
  DOM or Y.Doc. Played-step derivation (baseline first, then `sortTimeLayers` order,
  ties by id, skipping hidden and skipped layers), the local playback state (step index,
  playing flag, lens active flag, clamped navigation) and the per-step change summary
  derivation from the layer's own deltas.
- `apps/workspace/src/client/timeline.ts`: `installTimeline(collab)` wires the bar DOM,
  the controls, the 1 s play timer, the keyboard hint, the summary row and the local
  spec override. The override composes the current step with the existing
  `composeTimeLayeredProject` / `resolveRenderModelWithTimeLayers` and the same skip set
  the shared render path uses.
- `apps/workspace/src/client/context.ts`: `CollabContext` gains the timeline members.
- `apps/workspace/src/client/collab-app.ts`: install call; the diagram subscription
  consults the timeline override before applying the shared payload; the time-layer
  subscription reconciles the step list and exits the lens when the shared active layer
  changes; the keydown dispatch handles the new registry actions; Escape exits the lens.
- `apps/workspace/src/client/ui/shortcuts.ts`: three new rows and `matchShortcut` cases.
- `apps/workspace/public/index.html`: `#timeline-bar` inside `#canvas-container`,
  directly above `#tool-island`.
- `apps/workspace/public/styles/app.css`: bar styles and the `.badge.deprecated`
  variant, colours from the existing brand tokens only, light and dark themes.
- `apps/workspace/public/i18n/{en,ru,zh-CN}/strings.json`: `timeline.*` keys in all
  three locales in the same commit.
- `apps/workspace/src/client/timeline-playback.test.ts`: unit tests (step sequence,
  counter, navigation, summary, local state purity).
- `apps/workspace/tests/e2e/lw-chg-031-timeline.spec.ts`: e2e for the bar, controls,
  keyboard, read-only session, no-layer model, placement, themes and locales, at least
  one scenario through `forEachViewport`.

## Frame access

Figma is read-only for the implementer and was not readable in this session (no access
or tool; the skill `visual-check-against-frame` says to record this instead of drawing
from memory). The layout follows the maintainer decisions in issue #118, which fix the
placement, the controls, the tokens and the badge variant. The frame-by-frame comparison
rows in the pull request name what still needs the maintainer's PNG export of the nodes
(126:3262, 126:3431, 137:5008, 126:5938, 126:3769, 126:6161, 138:5360, 135:5006):
the exact keyboard-hint wording, the summary caption placement and the Deprecated badge
styling. Screenshots per viewport, theme and language are produced by the e2e run into
the gitignored `artifacts/` folder.

## Risks

- The playback lens overrides `ui.spec` locally; every shared Y.Doc update must re-apply
  the override, or the canvas would flash the shared state. The diagram subscription
  consults the override on every update, and step changes recompute it directly.
- A layer deleted or hidden mid-play changes the step list; the step index is clamped
  and the lens keeps playing the remaining steps.
- The 1 s timer must be cleared on pause, on lens exit and on unmount, so no interval
  survives the bar.