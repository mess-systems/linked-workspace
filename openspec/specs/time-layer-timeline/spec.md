# time-layer-timeline Specification

## Purpose

Acceptance scenarios of `lw-chg-031-timeline-playback` for the new capability
`time-layer-timeline`: an interactive timeline bar that plays a diagram through its
ArchJSON time layers. Source: the approved `proposal.md` and the maintainer decisions in
issue #118. Requirements referenced by id: LW-FR-MDL-005, LW-FR-EDT-001, LW-FR-DAT-001,
LW-FR-EDT-003, LW-FR-EDT-009. Ids are stable; every scenario has a test whose title
starts with `[lw-chg-031-timeline-playback/AC-n]`.

## Requirements

### Requirement: Played step sequence and counter

The timeline SHALL derive its steps only from the ArchJSON time layers: the baseline
first, then each time layer in `orderIndex` order (ties by id, as `sortTimeLayers`),
skipping layers with `visible: false` and ids in `skipLayerIds`. The step counter SHALL
count only the steps that are played.

#### Scenario: AC-1 Steps and counter with visible layers

- **WHEN** a viewer opens the timeline on `tools/fixtures/arch-diagram/time-layers.archjson` with both layers visible
- **THEN** the played steps are Base, 3Q2026, 2027 in that order
- **AND** the step counter shows three steps and the current step position with the layer label (Base for the baseline)

#### Scenario: AC-2 Hidden and skipped layers are not played

- **WHEN** the layer `2027` has `visible: false` (or its id is in `skipLayerIds`)
- **THEN** the played steps are Base, 3Q2026 and the counter shows two steps
- **AND** play, step buttons and the slider never land on the hidden layer

### Requirement: Playback controls

The timeline bar SHALL offer play/pause, step back, step forward, a time slider over the
played steps and a current step label. Play SHALL advance one step per second and SHALL
stop at the last step; there is no speed control and no looping.

#### Scenario: AC-3 Play, pause and stop at the last step

- **WHEN** a viewer presses play on the first step
- **THEN** the timeline advances one step per second
- **AND** pressing pause keeps the current step
- **AND** play stops at the last step without looping back to the first

#### Scenario: AC-4 Step back, step forward and slider

- **WHEN** a viewer uses step back, step forward or drags the time slider
- **THEN** the current step moves to the previous, next or chosen played step
- **AND** the controls clamp at the first and last step (step back on the first step and step forward on the last step change nothing)

### Requirement: Whole diagram and per-step change summary

Each step SHALL show the whole diagram composed up to that layer with the existing
composer and resolver, keeping the cumulative `timeLayerVisual` emphasis, and SHALL show
what changed in that step: added, changed, removed and deprecated objects, derived from
the layer's own deltas. Deprecated objects SHALL use the existing Badge component in its
Deprecated variant.

#### Scenario: AC-5 Whole diagram at every step

- **WHEN** a viewer moves to a step
- **THEN** the canvas shows the whole diagram composed up to that layer with the existing composer and resolver
- **AND** the cumulative emphasis keeps showing inherited objects muted and added or modified objects emphasized

#### Scenario: AC-6 Per-step change summary with the Deprecated badge

- **WHEN** a viewer is on the step of a layer that adds, patches, removes or deprecates objects
- **THEN** the summary lists the added, changed, removed and deprecated objects of that layer's own deltas
- **AND** a deprecated object carries the existing Badge component in its Deprecated variant, not a separate badge
- **AND** the Base step shows no changes

### Requirement: Local playback that never writes

Playback SHALL be per-client local state, like the active view. It SHALL never call
`setActiveTimeLayerId`, SHALL write nothing to the shared Y.Doc and SHALL change no file.
Read-only viewers SHALL play the timeline locally; the write-gated layer selection in the
Layer menu stays as it is.

#### Scenario: AC-7 Editor session plays without writing

- **WHEN** a viewer with write access plays, pauses, steps or drags the slider
- **THEN** the shared `activeTimeLayerId` is unchanged and no Y.Doc update originates from the playback
- **AND** no model file changes and the Layer menu behaviour is unchanged

#### Scenario: AC-8 Read-only session plays locally

- **WHEN** a read-only viewer plays the timeline
- **THEN** the steps advance locally and the canvas shows each step
- **AND** no write is attempted and the read-only state of the write actions is unchanged

### Requirement: Bar presence and placement

A model without time layers SHALL show no timeline bar and the diagram SHALL work as
today. The bar SHALL sit at the bottom of the canvas directly above the tool island and
SHALL NOT overlap the tool island or the minimap at 1280x720, 1024x640 and 1280x557.

#### Scenario: AC-9 No bar without time layers

- **WHEN** a viewer opens a model without time layers
- **THEN** no timeline bar is shown and the diagram works as today

#### Scenario: AC-10 Placement above the tool island at every viewport

- **WHEN** a viewer opens a model with time layers at 1280x720, 1024x640 or 1280x557
- **THEN** the timeline bar sits directly above the tool island
- **AND** its bounding box overlaps neither the tool island nor the minimap

### Requirement: Keyboard access

Every control SHALL be focusable and operable from the keyboard. The playback shortcuts
SHALL be registered in the one shortcut registry (LW-FR-EDT-003) without colliding with
existing canvas bindings. The slider SHALL move with the arrow keys when focused. The
keyboard hint SHALL be shown as in frame 126:3262.

#### Scenario: AC-11 Keyboard operation and registry

- **WHEN** a viewer uses the keyboard
- **THEN** the playback shortcuts are in the shortcut registry and do not collide with existing bindings
- **AND** every control is focusable and operable from the keyboard, the focused slider moves with the arrow keys, and the keyboard hint is visible

### Requirement: Brand themes and locales

The bar SHALL use the mess.systems brand through the existing tokens with one signal red
accent (for example the current step on the slider), SHALL work in the light and dark
themes, and SHALL show its strings in en, ru and zh-CN through the i18n catalogs.

#### Scenario: AC-12 Light and dark themes

- **WHEN** a viewer switches between the light and the dark theme
- **THEN** the timeline bar colours come from the design tokens in both themes
- **AND** the current step accent uses the signal red token

#### Scenario: AC-13 Three locales

- **WHEN** a viewer switches the language to en, ru or zh-CN
- **THEN** every timeline string (controls, step label, counter, summary, hint) is shown in that language
- **AND** nothing overflows or is clipped at the standard viewports
