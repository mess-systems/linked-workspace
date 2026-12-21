# Spec Delta: connect-tool

## Purpose

Acceptance scenarios of `lw-chg-032-canvas-edges-palette-presentation` for the Connect (C) tool: gesture fixes and immediate relation creation. Source: maintainer feedback of 2026-12-21 (issue #120, section C). Related requirements: LW-FR-EDT-002, LW-FR-EDT-003, LW-FR-EDT-004. Ids AC-19 to AC-26 are stable; tests carry `[lw-chg-032/CONNECT-n]` in the title.

## ADDED Requirements

### Requirement: Connect creates relations on completion

The Connect tool SHALL create a relation immediately when a connection is completed, with the last used relation type, and focus the inline label editor on the new edge.

#### Scenario: AC-19 (CON-1) Drag and release creates a relation

- **WHEN** Connect is active and the person drags from element A and releases over element B
- **THEN** a relation A to B exists at once, drawn on the canvas
- **AND** the label editor has focus on it

#### Scenario: AC-20 (CON-2) Click-click creates a relation

- **WHEN** Connect is active and the person clicks A then B
- **THEN** the same happens as AC-19 (CON-1)

#### Scenario: AC-21 (CON-3) Release on empty canvas or Escape cancels

- **WHEN** the person releases over empty canvas or presses Escape
- **THEN** no relation is created and no dashed line remains

#### Scenario: AC-22 (CON-4) Preview starts at the port

- **WHEN** a connection starts at a port
- **THEN** the preview line starts at that port

#### Scenario: AC-23 (CON-5) Last used relation type

- **WHEN** a connection is completed twice in a row
- **THEN** the second relation uses the type of the first
- **AND** the first relation of a session uses the documented default

#### Scenario: AC-24 (CON-6) Empty label is allowed

- **WHEN** the label editor is open on a new edge and the person presses Escape or leaves it empty
- **THEN** the relation stays without a label
- **AND** one Ctrl+Z removes the relation

#### Scenario: AC-25 (CON-7) Relation stays editable

- **WHEN** a relation has just been created
- **THEN** the person can change its type, flow or properties from the edge toolbar or inspector

#### Scenario: AC-26 (CON-8) Read-only session explains unavailability

- **WHEN** the session is read-only
- **THEN** Connect explains why it is unavailable (existing behaviour stays)
