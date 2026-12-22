# Spec Delta: render-export-fidelity

## Purpose

Acceptance scenarios of `lw-chg-033-ui-proposal-preview-mcp-fixes` for headless and
export PNG rendering (issue #125, track B.2 / phase P2, maintainer report of
2026-12-22). Related requirements: LW-FR-RND-002, LW-FR-RND-011, LW-NFR-PERF-004,
LW-NFR-TST-006. Ids AC-7 to AC-8 are stable; tests carry
`[lw-chg-033-ui-proposal-preview-mcp-fixes/AC-n]` in the title. Extends the accepted
`render-export-fidelity` capability: the existing requirement that edge labels stay
inside their frame covered interactive placement; this delta covers routed placement
and export bounds.

## ADDED Requirements

### Requirement: Routed edge labels stay inside their container

Automatic edge routing SHALL place edge labels so they stay anchored beside their edge
inside the containing frame, matching the interactive label placement rules
(LW-FR-RND-011). This extends the accepted requirement that edge labels stay inside
their frame to the routed (automatic) placement path.

#### Scenario: AC-7 Edge labels inside containers stay anchored beside their edge

- **WHEN** a diagram with edges inside a container is rendered, on the canvas or in an exported image
- **THEN** each edge label sits beside its own edge inside the container
- **AND** no label drifts outside the container or overlaps a sibling node

### Requirement: Exported images fit their content

Headless and export rendering SHALL size the image to the actual content - nodes,
containers, routed edges, manual waypoints and edge labels - plus uniform padding,
instead of a fixed minimum canvas (LW-FR-RND-002, LW-NFR-PERF-004, LW-NFR-TST-006).

#### Scenario: AC-8 Exported PNG auto-fits content with uniform padding

- **WHEN** a person or an agent exports or headlessly renders a diagram to PNG
- **THEN** the image bounds contain every node, container, routed edge and edge label with uniform padding on all sides
- **AND** no label is clipped at the top or left edge
- **AND** a small diagram does not gain a forced empty strip at the bottom
- **AND** an empty or tiny view still produces a small sensible minimum image
