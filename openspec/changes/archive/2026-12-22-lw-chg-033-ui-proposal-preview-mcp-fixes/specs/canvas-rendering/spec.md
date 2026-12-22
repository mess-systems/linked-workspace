# Spec Delta: canvas-rendering

## Purpose

Acceptance scenarios of `lw-chg-033-ui-proposal-preview-mcp-fixes` for node card
rendering (issue #125, track B.2 / phase P2, maintainer report of 2026-12-22).
Related requirements: LW-FR-RND-010, LW-FR-RND-011. Ids AC-9 to AC-10 are stable;
tests carry `[lw-chg-033-ui-proposal-preview-mcp-fixes/AC-n]` in the title. Extends
the accepted `canvas-rendering` capability. Note: AC-10 narrows the accepted
LW-FR-RND-010 text, which assumes a property-count line on node cards; the maintainer
decision recorded in issue #125 removes that line, and the requirements repository
text needs a matching update (see design.md).

## ADDED Requirements

### Requirement: Container headers wrap instead of truncating

Container (grouping / composite symbol) headers SHALL wrap a long domain label onto up
to two lines, adjusting the header band, instead of truncating it early on a single
line (LW-FR-RND-010, LW-FR-RND-011). This narrows the accepted ellipsis rule for
container headers only; ordinary node titles keep their existing behaviour.

#### Scenario: AC-9 Long container labels wrap onto a second line

- **WHEN** a container's domain label is too long for one line at the container's width
- **THEN** the label wraps onto a second line within the header band
- **AND** the header band grows to fit both lines instead of cutting the text with an ellipsis after the first line

### Requirement: Node cards omit the raw property count

Node cards SHALL NOT render a raw property-count line, on the interactive canvas or in
exported images; properties remain inspectable in the Inspector panel (maintainer
decision recorded in issue #125). This removes the property-count line that
LW-FR-RND-010 described; the requirements repository text needs a matching update.

#### Scenario: AC-10 Node cards show no raw property-count line

- **WHEN** a person looks at a node card on the canvas or in an exported PNG, and the node carries properties
- **THEN** no raw property-count text is drawn on the card
- **AND** the node's properties remain visible in the Inspector panel when the node is selected
