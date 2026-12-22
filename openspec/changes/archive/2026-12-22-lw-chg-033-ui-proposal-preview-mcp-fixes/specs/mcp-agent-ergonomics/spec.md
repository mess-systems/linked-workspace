# Spec Delta: mcp-agent-ergonomics

## Purpose

Acceptance scenarios of `lw-chg-033-ui-proposal-preview-mcp-fixes` for MCP client
compatibility and ergonomics (issue #125, tracks C.1 and C.2 / phases P3 and P4,
maintainer report of 2026-12-22). Related requirements: LW-FR-AGT-010, LW-FR-AGT-012,
LW-FR-AGT-017, LW-FR-AGT-019, LW-FR-REV-003. Ids AC-11 and AC-13 to AC-17 are stable;
tests carry `[lw-chg-033-ui-proposal-preview-mcp-fixes/AC-n]` in the title. Extends
the accepted `mcp-agent-ergonomics` capability. Three accepted texts are narrowed by
maintainer decisions recorded in issue #125 and flagged in design.md: the envelope
requirement (AC-11), the proposal state vocabulary of LW-FR-REV-003 (AC-14), and the
mandated full model preview of LW-FR-AGT-012 (AC-17).

## ADDED Requirements

### Requirement: Standard MCP client revisions connect

The MCP server SHALL accept initialize handshakes from standard MCP clients on the
revisions 2025-03-26, 2025-06-18, 2025-11-25 and 2026-07-28, without requiring the
custom envelope fields, while existing 2026-07-28 envelope clients keep working
unchanged (LW-FR-AGT-010). This narrows the accepted requirement "Envelope-less
initialize gets an actionable error": the actionable error remains for malformed
requests, while standard revisions without the custom envelope now connect.

#### Scenario: AC-11 A standard 2025-03-26 client connects and calls tools

- **WHEN** a standard MCP client sends initialize with protocol version 2025-03-26 and no custom envelope fields or headers
- **THEN** the handshake completes and the client can list and call tools
- **AND** clients on 2025-06-18, 2025-11-25 and 2026-07-28 continue to work exactly as before

### Requirement: Tool errors carry a consistent error flag

Every MCP tool result that reports a failure SHALL set the protocol error flag, so
clients can rely on one signal (LW-FR-AGT-019).

#### Scenario: AC-13 Validation failure sets the error flag

- **WHEN** an agent calls the operation validation tool with operations that fail validation
- **THEN** the tool result carries the protocol error flag set to true
- **AND** the result still contains the per-operation results describing each failure

### Requirement: Proposal status vocabulary is consistent

Every MCP tool and REST endpoint SHALL report a proposal's status with one vocabulary -
pending until decided, then accepted or rejected - and a decided proposal SHALL always
report that it is not stale (LW-FR-REV-003, LW-FR-AGT-017). This unifies the vocabulary
on `pending`: the accepted LW-FR-REV-003 text says `open`, and the requirements
repository text needs a matching update (maintainer decision recorded in issue #125).

#### Scenario: AC-14 Status reads pending until decided and decided proposals are never stale

- **WHEN** an agent or a person reads a proposal through any MCP tool or REST endpoint before it is decided
- **THEN** its status reads pending everywhere
- **AND** after the proposal is accepted or rejected, every read reports the decided status and reports that the proposal is not stale, even when its base revision is older than the current model

### Requirement: An agent lists proposals without knowing a model id

The proposal list tool SHALL accept an omitted model reference and then list proposals
across all models, including pending new-model proposals (LW-FR-AGT-017,
LW-FR-AGT-018).

#### Scenario: AC-15 Proposal list works without a model reference

- **WHEN** an agent calls the proposal list tool with no model reference
- **THEN** the result lists pending proposals across all models
- **AND** pending new-model proposals are included
- **AND** an optional status filter narrows the list

### Requirement: Tool schemas describe each operation precisely

The published tool schema SHALL describe each write operation as its own variant with
its exact required and optional fields, so an agent can tell from the schema what each
operation needs (LW-FR-AGT-010, LW-FR-AGT-012).

#### Scenario: AC-16 Tools list exposes per-operation schemas

- **WHEN** an agent lists the tools and inspects the schema of the operation-based write and validation tools
- **THEN** each operation appears as its own variant with its required fields marked as required
- **AND** in particular an element update requires its set of fields as an object, visibly distinct from operations that need no set

### Requirement: Tool responses are compact by default

The operation validation and write tools SHALL omit the full model document from their
response unless the caller explicitly asks for it, keeping results, warnings,
conflicts and compact counts (LW-FR-AGT-012). This narrows the accepted LW-FR-AGT-012
text, which mandated a full model preview in every result; the maintainer decision
recorded in issue #125 makes the preview opt-in, and the requirements repository text
needs a matching update.

#### Scenario: AC-17 Responses omit the full model unless explicitly requested

- **WHEN** an agent calls the operation validation or write tool without asking for a preview
- **THEN** the response contains the per-operation results, warnings, conflicts and compact counts, and no full model document
- **AND** when the agent explicitly requests the preview, the response includes the full model document after the proposal
