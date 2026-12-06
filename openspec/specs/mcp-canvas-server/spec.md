# mcp-canvas-server Specification

## Purpose

How an external agent connects to the workspace over MCP, reads one view of a model, and proposes operations. Source requirements: LW-FR-AGT-010, LW-FR-AGT-011, LW-FR-AGT-012, LW-FR-AGT-013, LW-FR-AGT-014, LW-FR-ACC-009 (and LW-FR-AGT-005, which this change completes). Scenario ids AC-1 and up are stable; the pull request that implements this change reports a pass mark per id. Tool names follow `design.md`: `canvas_snapshot` and `canvas_act`.

## Requirements

### Requirement: An agent connects over a standard MCP transport

The workspace SHALL serve MCP over Streamable HTTP at `/mcp` and over stdio through `mess-arch mcp`, SHALL complete the MCP initialization handshake before any tool call, and SHALL list the canvas tools, as required by LW-FR-AGT-010.

#### Scenario: AC-1 Agent connects over stdio

- **WHEN** a user adds `mess-arch mcp --workspace <dir>` as an MCP server in an MCP client
- **THEN** the client completes initialization and lists the `canvas_snapshot` and `canvas_act` tools

#### Scenario: AC-2 Agent connects over HTTP

- **WHEN** an MCP client connects to `/mcp` of a running workspace
- **THEN** it completes initialization and lists the same tools as over stdio
- **AND** a request sent before initialization gets a protocol error

### Requirement: An agent reads one view

`canvas_snapshot` SHALL return one view of one model with its revision, as required by LW-FR-AGT-011.

#### Scenario: AC-3 Snapshot of a view

- **WHEN** an agent calls `canvas_snapshot` for the default view of the fixture model
- **THEN** the result lists every element and relation of that view with type, name and position, and no element of another model
- **AND** it contains the model revision, the catalog types and the operations the agent may use
- **AND** the result matches the published snapshot schema

### Requirement: An agent proposes operations and changes nothing

`canvas_act` SHALL validate a list of operations against the schema and the catalog and SHALL create one proposal, never a change to the file or the canvas, as required by LW-FR-AGT-012 and LW-FR-ACC-009.

#### Scenario: AC-4 Act creates a proposal and leaves the model unchanged

- **WHEN** an agent with edit access calls `canvas_act` with operations that add an element and a relation
- **THEN** the result contains a proposal identifier and a preview that passes the schema
- **AND** the model file and the canvas are unchanged

#### Scenario: AC-5 Invalid operation is rejected

- **WHEN** an agent calls `canvas_act` with an element type that is not in the catalog
- **THEN** no proposal is created
- **AND** the error names the index of the failing operation and the `type` field

#### Scenario: AC-6 Read-only agent

- **WHEN** an agent whose policy grants only read access lists the tools and then calls `canvas_act` directly
- **THEN** `canvas_act` is not in the list
- **AND** the direct call gets the same denial as a canvas write by that principal

### Requirement: A proposal records where it came from

A proposal SHALL store its provenance as set by the server and by the caller, as required by LW-FR-AGT-013, and the number of open proposals per principal SHALL be limited, as required by LW-FR-AGT-014.

#### Scenario: AC-7 Provenance is checked and set by the server

- **WHEN** a client sends `canvas_act` with source kind `collector` and an operation without a confidence
- **THEN** no proposal is created and the error names the missing confidence
- **AND** a confidence of 1.5 is rejected the same way
- **AND** when the request body names a different principal, the stored principal is still the authenticated one

#### Scenario: AC-8 Open proposal limit

- **WHEN** one principal already has the configured number of open proposals and calls `canvas_act` again
- **THEN** the call is denied with a message that names the limit
- **AND** the denial is in the audit log
