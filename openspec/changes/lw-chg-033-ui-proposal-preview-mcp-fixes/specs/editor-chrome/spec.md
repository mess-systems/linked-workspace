# Spec Delta: editor-chrome

## Purpose

Acceptance scenarios of `lw-chg-033-ui-proposal-preview-mcp-fixes` for the editor chrome
layout regressions (issue #125, track A / phase P0, maintainer report of 2026-12-22).
Related requirements: LW-FR-EDT-002, LW-FR-EDT-004, LW-FR-META-001, LW-NFR-A11Y-001.
Ids AC-1 to AC-3 are stable; tests carry `[lw-chg-033-ui-proposal-preview-mcp-fixes/AC-n]`
in the title. New capability: no accepted spec covered the bottom toolbar, the shared
text-input dialog or the Library panel layout.

## ADDED Requirements

### Requirement: The bottom toolbar and the shared text dialog lay out cleanly

The editor SHALL lay out its bottom toolbar and its shared text-input dialog so that
controls stay on one row inside their bounds and inputs are fully usable, at every
supported viewport (LW-FR-EDT-002, LW-FR-EDT-004, LW-NFR-A11Y-001).

#### Scenario: AC-1 Bottom toolbar keeps one row with the profile selector

- **WHEN** the person opens the editor and looks at the bottom toolbar, at any supported window size
- **THEN** the edge-style choices (Elbow, Straight) and the presentation profile selector sit on a single horizontal row inside the toolbar pill
- **AND** no label is clipped, wrapped onto a second line, or overlapped by a neighbouring control

#### Scenario: AC-2 New-layer dialog input is full width with clean separation

- **WHEN** the person opens the dialog that asks for a new time layer id
- **THEN** the text input spans the full dialog width
- **AND** a visible gap separates the input from the action bar below it

### Requirement: The Library panel lists entries readably

The Library panel SHALL render every entry with clear spacing, a human-readable type
label and a distinct in-view marker, keep its sections visually separate, and wrap
source links at word boundaries (LW-FR-EDT-002, LW-FR-META-001, LW-NFR-A11Y-001).

#### Scenario: AC-3 Library entries show dot, name, readable type and in-view badge

- **WHEN** the person opens the Library panel
- **THEN** every element entry shows its color dot, its name and a human-readable type label (not a raw enum constant), with visible spacing between them
- **AND** entries already present in the current view carry a distinct, styled badge
- **AND** the cloud presets and their nesting-rules note form their own clearly separated section above the model elements list
- **AND** icon pack source links wrap at word boundaries instead of breaking mid-word
