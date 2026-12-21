# Spec Delta: edge-styling

## Purpose

Acceptance scenarios of `lw-chg-032-canvas-edges-palette-presentation` for edge styles: Elbow (default) and Straight only; Curve removed. Source: maintainer decisions of 2026-12-21 (issue #120, section A). Related requirements: LW-FR-RND-009, LW-FR-RND-010, LW-FR-MDL-006. Ids AC-1 to AC-5 are stable; tests carry `[lw-chg-032/EDGE-STY-n]` in the title.

## ADDED Requirements

### Requirement: Exactly two edge styles

The editor SHALL offer exactly two automatic edge styles: Elbow (`orthogonal`, the default) and Straight (`straight`). Curve (`curved`) SHALL be removed completely.

#### Scenario: AC-1 (STY-1) Edge style control offers Elbow and Straight only

- **WHEN** a person opens the edge style control of a view
- **THEN** it offers Elbow and Straight and nothing else

#### Scenario: AC-2 (STY-2) Validation rejects `curved`

- **WHEN** a model file with `edgeRouting` or `routing` set to `curved` is validated
- **THEN** validation fails and the message names `orthogonal` and `straight` as the allowed values

#### Scenario: AC-3 (STY-3) Straight draws one segment

- **WHEN** a view is set to Straight
- **THEN** each automatic edge is one straight segment between its ports
- **AND** clicking that segment selects the edge

#### Scenario: AC-4 (STY-4) Default is Elbow

- **WHEN** a view has no `edgeRouting`
- **THEN** its edges are drawn as Elbow

#### Scenario: AC-5 (STY-5) No curve code remains

- **WHEN** the repository is searched for edge curve code or strings (`quadratic`, `curved`, `route.curve`)
- **THEN** nothing remains outside git history and archived changes
