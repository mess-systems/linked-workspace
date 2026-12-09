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
