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
