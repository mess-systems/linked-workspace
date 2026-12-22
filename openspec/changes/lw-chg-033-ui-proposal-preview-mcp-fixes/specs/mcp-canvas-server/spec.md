# Spec Delta: mcp-canvas-server

## Purpose

Acceptance scenarios of `lw-chg-033-ui-proposal-preview-mcp-fixes` for the MCP canvas
server (issue #125, tracks B.1, C.1 and C.2 / phases P1, P3, P4, maintainer report of
2026-12-22). Related requirements: LW-FR-AGT-010, LW-FR-AGT-012, LW-FR-AGT-016,
LW-FR-AGT-017, LW-FR-RND-002, LW-FR-RND-011, LW-FR-MDL-006. Ids AC-6, AC-12, AC-18 and
AC-19 are stable; tests carry `[lw-chg-033-ui-proposal-preview-mcp-fixes/AC-n]` in the
title. Extends the accepted `mcp-canvas-server` capability with proposal rendering,
resource discovery, container/view edit operations and layout warnings.

## ADDED Requirements

### Requirement: An agent renders a pending proposal to PNG

The MCP server SHALL render a pending proposal to a PNG image on request, including
proposals whose model does not exist yet (LW-FR-RND-002, LW-FR-AGT-018, LW-FR-AGT-021).

#### Scenario: AC-6 PNG render of a pending proposal succeeds for every proposal kind

- **WHEN** an agent calls the PNG render tool with a model reference, a proposal reference and an optional view reference
- **THEN** the tool returns a valid PNG of the proposed view for a pending new-model proposal whose model does not exist yet
- **AND** the same call succeeds for a pending import proposal and for a pending operations proposal (operations applied to a copy, the stored model untouched)
- **AND** the call succeeds for every view of the proposal, defaulting to the first view when no view is named

### Requirement: An agent discovers server resources and prompts

The MCP server SHALL declare and serve resource and prompt discovery so standard
clients do not fail during auto-discovery, and SHALL expose the archjson JSON Schema
as a readable resource (LW-FR-AGT-010, LW-FR-MDL-006).

#### Scenario: AC-12 Resources and prompts are discoverable and readable

- **WHEN** a standard MCP client asks the server to list resources
- **THEN** the list includes the archjson schema resource
- **AND** reading that resource returns the valid archjson JSON Schema
- **AND** asking the server to list prompts returns an empty prompt list with a success response, never a method-not-found error

### Requirement: An agent edits view properties and containers through operations

The operation-based write tool SHALL let an agent change view properties and container
(composite symbol) definitions without resorting to a full-document import
(LW-FR-AGT-012, LW-FR-AGT-016).

#### Scenario: AC-18 View properties and containers are editable via operations

- **WHEN** an agent proposes operations that change a view's edge routing style, name or description, or create, update or remove a container with its domain label, bounds and member references
- **THEN** the operations validate and apply through the normal proposal flow
- **AND** the agent is not forced to fall back to a full-document import overwrite

### Requirement: Operation validation reports layout warnings

Operation validation and dry-run SHALL report structured layout warnings for
overlapping nodes and for edge labels that clip or collide (LW-FR-RND-011,
LW-FR-AGT-012). This extends the accepted node-level layout warnings with edge-label
checks.

#### Scenario: AC-19 Dry-run validation returns structured layout warnings

- **WHEN** an agent validates operations, or proposes them as a dry run, and the result would place nodes on top of each other or push an edge label out of its bounds or onto another label
- **THEN** the response carries structured layout warnings naming the problem and the affected items
- **AND** the proposal is still created or validated normally - warnings inform, they do not silently rewrite the model
