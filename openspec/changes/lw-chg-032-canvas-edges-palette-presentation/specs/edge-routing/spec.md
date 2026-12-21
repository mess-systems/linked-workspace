# Spec Delta: edge-routing

## Purpose

Acceptance scenarios of `lw-chg-032-canvas-edges-palette-presentation` for obstacle-avoiding routing, port spreading, collision-free labels, and reset of manual bends. Source: maintainer feedback of 2026-12-21 (issue #120, sections B and F). Related requirements: LW-FR-RND-001, LW-FR-RND-009, LW-FR-RND-010, LW-FR-RND-011. Ids AC-6 to AC-18 are stable; tests carry `[lw-chg-032/EDGE-RST-n]` and `[lw-chg-032/EDGE-RTE-n]` in the title.

## ADDED Requirements

### Requirement: One-click reset of manual edge bends

The editor SHALL provide one-click actions to reset a manually bent edge to Straight or Elbow, with explicit bending gestures and full toolbar visibility.

#### Scenario: AC-6 (RST-1) Straighten resets bends in one step

- **WHEN** an edge has bends and the person chooses Straighten
- **THEN** the edge becomes one straight segment between its ports in one step
- **AND** Ctrl+Z restores the bends

#### Scenario: AC-7 (RST-2) Drag on unselected edge selects without bending

- **WHEN** the person drags along an unselected edge
- **THEN** the edge is selected and keeps its shape

#### Scenario: AC-8 (RST-3) Escape cancels a waypoint drag

- **WHEN** the person drags a waypoint and presses Escape
- **THEN** the waypoint returns to where it started

#### Scenario: AC-9 (RST-4) Double click removes a waypoint

- **WHEN** the person double clicks a waypoint
- **THEN** it is removed

#### Scenario: AC-10 (RST-5) Toolbar buttons match the design system

- **WHEN** the edge toolbar is shown
- **THEN** its buttons look like the other toolbar buttons in light and dark themes
- **AND** are reachable by keyboard

#### Scenario: AC-11 (RST-6) Toolbar stays fully visible

- **WHEN** the connector is longer than the visible canvas
- **THEN** the toolbar is still fully visible

### Requirement: Obstacle-avoiding routing with port spreading

The editor SHALL route automatic edges around obstacles, spread edges that share a node side across separate ports, and place labels without collisions.

#### Scenario: AC-12 (RTE-1) Port spreading on a shared side

- **WHEN** three edges enter the same side of one element
- **THEN** they end at three different points on that side, in an order that avoids crossings among them

#### Scenario: AC-13 (RTE-2) Routing around obstacles

- **WHEN** an automatic edge would pass through another element
- **THEN** it goes around it

#### Scenario: AC-14 (RTE-3) Reciprocal edges are parallel

- **WHEN** two relations connect the same pair in opposite directions
- **THEN** both are visible as parallel lines

#### Scenario: AC-15 (RTE-4) Collision-free label placement

- **WHEN** a label would cover a line, another label or a box
- **THEN** it is placed at a clear spot next to its own edge

#### Scenario: AC-16 (RTE-5) Incremental recompute on drag

- **WHEN** an element is dragged
- **THEN** only the routes of its edges change
- **AND** the canvas stays responsive on the fixture with the most edges

#### Scenario: AC-17 (RTE-6) Export matches canvas

- **WHEN** the same view is exported to PNG or SVG
- **THEN** edges look like the canvas (same router)

#### Scenario: AC-18 (RTE-7) Manual routes are never rerouted

- **WHEN** an edge has manual waypoints
- **THEN** its route is unchanged
