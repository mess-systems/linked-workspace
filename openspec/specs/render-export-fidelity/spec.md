# render-export-fidelity Specification

## Purpose

Acceptance scenarios of `lw-chg-021-agent-dogfooding-fixes` for `render-export-fidelity`.
Source: dogfooding friction log F3-F7 (2026-12-09). Ids are stable; tests carry
`[lw-chg-021-agent-dogfooding-fixes/AC-n]` in the title.

## Requirements

### Requirement: Headless renders every repository language

The headless renderer SHALL render Latin and Cyrillic text with real glyphs.

#### Scenario: AC-1 Latin labels are not tofu

- **WHEN** a model whose element and edge labels are Latin-only is rendered headless to PNG
- **THEN** the Latin glyphs are present (font-subset coverage or pixel assertion), not empty boxes
- **AND** the same holds for the proposal preview of `model_create` and `canvas_import`
- **AND** a Cyrillic-only model still renders correctly

### Requirement: Export bounds respect node sizes

The export layout SHALL include every node's actual size and every frame border.

#### Scenario: AC-2 Wide nodes and frames are not clipped

- **WHEN** a view contains a node wider than the default width, a node taller than the default height, and a `GROUPING` frame extending to the right and bottom
- **THEN** the exported PNG and the proposal preview contain the whole node and the whole frame border
- **AND** the canvas bounds are computed from `node.width ?? NODE_WIDTH` and `node.height ?? NODE_HEIGHT` plus frame extents

### Requirement: Containers are visible

The product SHALL not silently drop a grouping the schema accepts (maintainer decision D10,
2026-12-10: render, do not document invisibility).

#### Scenario: AC-3 view.containers render as frames

- **WHEN** a view declares `containers` grouping nodes
- **THEN** the canvas and the export draw the containers as frames with their labels
- **AND** the frame drawing is the same code path as `GROUPING` frames, so labels, borders and export bounds behave identically
- **AND** a view mixing `containers` and `GROUPING` elements renders both without double frames

### Requirement: Edge labels stay inside their frame

Edge label placement SHALL not push a label out of the frame that contains both endpoints.

#### Scenario: AC-4 Labelled edge inside a GROUPING frame

- **WHEN** two nodes inside a `GROUPING` frame are connected by an edge with a label
- **THEN** the label is drawn inside the frame, near the edge, not at the frame border
- **AND** in a tall column-like frame several labelled edges keep distinct positions instead of piling at one border

### Requirement: Avatar nodes lay out their text

The `user_avatar` shape SHALL keep its title and description readable.

#### Scenario: AC-5 Avatar text is not clipped

- **WHEN** a node with kind `user_avatar` has a long title and a description
- **THEN** no glyph is cut by the shape bounds and the title does not overlap the avatar circle
- **AND** a pixel or geometry assertion pins the layout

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
