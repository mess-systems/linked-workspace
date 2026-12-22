# mcp-agent-ergonomics Specification

## Purpose

Acceptance scenarios of `lw-chg-021-agent-dogfooding-fixes` for `mcp-agent-ergonomics`.
Source: dogfooding friction log F1, F2, F8, F9, F10, F11 (2026-12-09). Ids are stable; tests
carry `[lw-chg-021-agent-dogfooding-fixes/AC-n]` in the title.

## Requirements

### Requirement: A stale server fails readiness, not every MCP call

The stand SHALL detect an outdated lazy-module graph at readiness and answer MCP import
failures structurally, without filesystem paths.

#### Scenario: AC-6 Stale lazy-module graph

- **WHEN** the process holds a module graph older than the working tree (a merge added an export to a lazily imported module)
- **THEN** the readiness probe reports not-ready (it imports the lazily loaded MCP modules)
- **AND** `POST /mcp` answers `503` with code `MCP_UNAVAILABLE` and a hint to restart the process
- **AND** the response body contains no absolute filesystem path
- **AND** `bun run preview` prints the commit it started from and warns when the working tree HEAD differs

### Requirement: Envelope-less initialize gets an actionable error

The HTTP MCP endpoint SHALL explain the envelope requirement instead of a self-contradictory
protocol-version error.

#### Scenario: AC-7 Universal client initialize

- **WHEN** a client posts a plain JSON-RPC `initialize` without the 2026-07-28 envelope
- **THEN** the error message states that the endpoint requires the revision envelope and names the supported client (`@modelcontextprotocol/client` >= 2.4 with the pinned revision)
- **AND** the message does not claim the requested version is unsupported while listing it as supported
- **AND** README "Connect an agent (MCP)" documents the client requirement
- **AND** the legacy era stays unsupported: no legacy code path, no envelope-less auto-accept, no backward-compatibility shim (maintainer decision D11, 2026-12-10)

### Requirement: An agent can read back its own model_create proposal

MCP proposal reads SHALL resolve `model_create` proposals by their target model id, as REST does.

#### Scenario: AC-8 proposal_list and proposal_get for a pending model_create

- **WHEN** an agent calls `model_create` and then `proposal_list` / `proposal_get` with the returned target `modelId`
- **THEN** the proposal is returned with its status (`pending`, later `accepted` / `rejected` / stale)
- **AND** no `MODEL_NOT_FOUND` is returned for a target id that only exists as a proposal
- **AND** the principal scoping of lw-chg-012 still applies

### Requirement: Preview images stay out of the tool text

Tool results SHALL not embed base64 previews in the text content meant for the model.

#### Scenario: AC-9 model_create result payload

- **WHEN** `model_create` or `canvas_import` succeeds with a preview
- **THEN** `content[0].text` is a short summary (proposal id, model id, diff counts) without base64
- **AND** the preview is available as an image content block or only in `structuredContent`
- **AND** a test pins the text size below a small bound (e.g. 2 KB)

### Requirement: Audit log lives with the workspace data

Both transports SHALL write the audit log inside `DATA_DIR`.

#### Scenario: AC-10 Audit path

- **WHEN** the HTTP server and the stdio MCP server handle write attempts
- **THEN** both append to `<DATA_DIR>/.audit/audit.jsonl`
- **AND** `docs/deployment.md` backup guidance covers the audit log

### Requirement: The preview stand does not silently discard work

The preview stand SHALL make its temporary data explicit and optionally keep it.

#### Scenario: AC-11 Preview data lifecycle

- **WHEN** `bun run preview` starts and later stops
- **THEN** it prints the temporary data path at start and reminds about it at stop
- **AND** with a keep-data flag the directory is preserved and its path printed
- **AND** without the flag the behaviour stays as today (copy removed on stop)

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
