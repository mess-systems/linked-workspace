# Spec Delta: presentation-profile

## Purpose

Acceptance scenarios of `lw-chg-032-canvas-edges-palette-presentation` for the presentation layer separation (ADR-022). Source: architecture requirement in maintainer feedback of 2026-12-21 (issue #120, section G). Related requirements: LW-FR-MDL-001, LW-FR-MDL-002, LW-FR-MDL-009. Ids AC-47 to AC-52 are stable; tests carry `[lw-chg-032/PRESENTATION-n]` in the title.

## ADDED Requirements

### Requirement: Presentation is a swappable layer

The way an architecture model looks SHALL be changeable without changing the model. Presentation SHALL be a named, swappable profile layer (L2) between the view layout (L1) and the renderer (L3), with the semantic model (L0) and behaviour never depending on it.

#### Scenario: AC-47 (PRF-1) Profile switch preserves semantics

- **WHEN** the person switches the view from one built-in profile to the other
- **THEN** every element keeps its type, name, id and relations
- **AND** the saved model differs only in the profile reference

#### Scenario: AC-48 (PRF-2) Style change does not change type

- **WHEN** an Application Component is shown red with an icon and then blue without one
- **THEN** the inspector and every export (Markdown, Mermaid) still say Application Component

#### Scenario: AC-49 (PRF-3) Theme and edge style changes write nothing semantic

- **WHEN** the theme or the edge style changes
- **THEN** no element or relation is written

#### Scenario: AC-50 (PRF-4) New element type uses profile default rule

- **WHEN** a new element type is added to the catalog
- **THEN** it is drawn through the profile default rule without any renderer change

#### Scenario: AC-51 (PRF-5) Boundary script enforces layer separation

- **WHEN** the boundary script runs
- **THEN** it fails on any import of the presentation module from model or behaviour packages

#### Scenario: AC-52 (PRF-6) Router is selected through the profile

- **WHEN** a router is selected through the profile
- **THEN** canvas, hit testing and export use the same `EdgeRouter` implementation
