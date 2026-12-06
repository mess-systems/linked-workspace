# layout-validation Specification

## Purpose

Acceptance scenarios of `lw-chg-011-layout-validation-and-placement` for `layout-validation`. Source requirements: LW-FR-RND-011. Ids are stable; tests carry `[lw-chg-011-layout-validation-and-placement/AC-n]` in the title.

## Requirements

### Requirement: Layout validation

The workspace SHALL behave as described in the scenarios below (LW-FR-RND-011).

#### Scenario: AC-1 Title stays visible on a short node

- **WHEN** a node of the default size with properties is drawn at zoom 100 percent in the editor and in a PNG export
- **THEN** its title is drawn
- **AND** the property line is not drawn when there is no room for both

#### Scenario: AC-2 Short node is reported

- **WHEN** `canvas_act` places a node whose height cannot hold its title
- **THEN** the operation result contains a `TITLE_CLIPPED` warning for that node
- **AND** the proposal is still created

#### Scenario: AC-3 Overlap and container warnings

- **WHEN** `canvas_act` places a node over another node and a node outside its container
- **THEN** the results contain `NODE_OVERLAP` and `OUTSIDE_CONTAINER` warnings naming the nodes

#### Scenario: AC-4 Place inside a container

- **WHEN** an agent places a node with strategy `inside` and a container as anchor
- **THEN** the node lies inside the container with at least 24 px padding
- **AND** it overlaps no other node

#### Scenario: AC-5 Place relative to a node

- **WHEN** an agent places nodes with strategies `below`, `right`, `row` and `grid`
- **THEN** each node is placed at the stated side or in the stated pattern with the stated gap
- **AND** no placed node overlaps another

#### Scenario: AC-6 Automatic layout

- **WHEN** an agent runs `auto_layout` on the cloud template fixture view
- **THEN** the preview has no overlapping nodes and no node outside its container
