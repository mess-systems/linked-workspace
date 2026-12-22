# Spec Delta: edge-label-editing

## Purpose

Acceptance scenarios of `lw-chg-032-canvas-edges-palette-presentation` for inline edge label editing. Source: maintainer feedback of 2026-12-21 (issue #120, section D). Related requirements: LW-FR-EDT-005, LW-FR-EDT-006, LW-FR-EDT-007. Ids AC-27 to AC-34 are stable; tests carry `[lw-chg-032/LABEL-n]` in the title.

## ADDED Requirements

### Requirement: Inline edge label editor

The editor SHALL provide an inline text editor for edge labels, opened by double click on the label or by Enter on a selected edge, saving through the same write path as the edge dialog.

#### Scenario: AC-27 (LBL-1) Double click opens the editor

- **WHEN** the person double clicks the label of an edge
- **THEN** a text field appears over the label with the text selected

#### Scenario: AC-28 (LBL-2) Enter saves in one undo step

- **WHEN** they type and press Enter
- **THEN** the label changes on the canvas and for other connected clients
- **AND** one Ctrl+Z restores the old label

#### Scenario: AC-29 (LBL-3) Escape cancels

- **WHEN** they press Escape
- **THEN** nothing changes

#### Scenario: AC-30 (LBL-4) Empty value removes the label

- **WHEN** they clear the text and press Enter
- **THEN** the edge has no label

#### Scenario: AC-31 (LBL-5) Read-only relations show the reason

- **WHEN** the relation is inherited in a time layer or the session is read-only
- **THEN** no editor opens and the reason is shown (the read-only dialog opens)

#### Scenario: AC-32 (LBL-6) Editor scales with zoom

- **WHEN** the canvas is zoomed to 50 percent and 200 percent
- **THEN** the field sits on the label at both zooms

#### Scenario: AC-33 (LBL-7) Double click on the line opens the dialog

- **WHEN** the person double clicks the edge line away from the label
- **THEN** the existing dialog opens

#### Scenario: AC-34 (LBL-8) Enter on a selected edge opens the editor

- **WHEN** an edge is selected and the person presses Enter
- **THEN** the editor opens
