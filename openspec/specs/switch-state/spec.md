# switch-state Specification

## Purpose

Acceptance scenarios of `lw-chg-026-room-view-switch-state` for `switch-state`.
Ids are stable; tests carry `[lw-chg-026-room-view-switch-state/AC-n]` in the title.

## Requirements

### Requirement: Save state is per-room and always consistent

The client SHALL recompute baseline, divergence and saved flag atomically on room switch, and the
chip, chevron and Save label SHALL always agree.

#### Scenario: AC-1 Dirty room A to clean room B

- **WHEN** the user has unsaved edits in room A and opens room B whose server revision is clean
- **THEN** the top bar shows Saved (no unsaved dot, no chip) for room B
- **AND** returning to room A restores its unsaved chip with the correct count
- **AND** no state (modelSaved, divergence, savePhase) leaks between rooms

#### Scenario: AC-2 Dirty room A to dirty room B

- **WHEN** both rooms have unsaved edits and the user switches between them
- **THEN** each room shows its own unsaved count and changed-items list
- **AND** Discard in room B does not touch room A's local edits

### Requirement: Minimap and canvas render the same view revision

The client SHALL render the main canvas and the minimap from the same view revision, hiding the minimap for empty views.

#### Scenario: AC-3 Empty view hides the minimap

- **WHEN** the user switches to a view with no nodes and no edges
- **THEN** the minimap is hidden in the same frame batch as the empty main canvas
- **AND** switching back to a non-empty view shows a minimap matching that view's nodes

#### Scenario: AC-4 View switch never paints a stale frame

- **WHEN** the user switches between two non-empty views
- **THEN** main canvas and minimap both show the target view's nodes immediately
- **AND** an e2e asserts minimap pixel content changes with the view (no previous-view frame)
