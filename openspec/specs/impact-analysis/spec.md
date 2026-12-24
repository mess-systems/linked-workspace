# impact-analysis

## Purpose

Acceptance scenarios of `lw-chg-034-architecture-knowledge-standards` for the read-only
`impact_analysis` MCP tool (issue #127, Pillar 1). Id AC-4 is stable; tests carry
`[lw-chg-034-architecture-knowledge-standards/AC-n]` in the title.

## Requirements

### Requirement: An agent analyses upstream and downstream impact of an element

The MCP server SHALL expose a read-only `impact_analysis` tool that returns the upstream
and/or downstream dependency graph for a given L0 element, with hop distance, crossed
`trustBoundary` transitions, affected `owner` values, and linked `docs/` entries.

#### Scenario: AC-4 impact_analysis returns a deterministic dependency graph

- **WHEN** an agent calls `impact_analysis` with a `modelId`, an `elementId`, an optional
  `direction` (`upstream` | `downstream` | `both`), and an optional `maxDepth`
- **THEN** the tool returns the impacted L0 elements and relations with their hop distance from
  the starting element
- **AND** every relation that crosses a `trustBoundary` is explicitly flagged
- **AND** the distinct `owner` values of all impacted elements are listed
- **AND** linked `docs/` entries (ADRs and notes) for impacted nodes are included when the docs
  knowledge layer is present, or an empty array otherwise
- **AND** the result respects `maxDepth` when provided
- **AND** the tool performs no mutation and creates no proposal

### Requirement: Model-wide graph

The workspace SHALL ensure that when a user requests impact, connections outside the active view appear.

#### Scenario: AC-16 Model-wide graph

- **WHEN** a user requests impact
- **THEN** connections outside the active view appear
