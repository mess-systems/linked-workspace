# stable-ids Specification

## Purpose

Acceptance scenarios of `lw-chg-010-stable-ids-structured-errors` for `stable-ids`. Source requirements: LW-FR-AGT-019. Ids are stable; tests carry `[lw-chg-010-stable-ids-structured-errors/AC-n]` in the title.

## Requirements

### Requirement: Stable ids

The workspace SHALL behave as described in the scenarios below (LW-FR-AGT-019).

#### Scenario: AC-1 Readable id

- **WHEN** a person creates a model named "Payments API" from the template `cloud-web-service`
- **THEN** its id is `cloud-web-service-payments-api`

#### Scenario: AC-2 Id survives a restart

- **WHEN** a model is created and the workspace restarts with the same data directory
- **THEN** the same id opens the model in the editor
- **AND** `canvas_snapshot` for that id succeeds

#### Scenario: AC-3 Duplicate name is rejected

- **WHEN** a person or an API caller creates a model whose name equals an existing name apart from case and surrounding spaces
- **THEN** no model is created
- **AND** the error code is `DUPLICATE_NAME` and the error names the existing id

#### Scenario: AC-4 Unknown id lists candidates

- **WHEN** an HTTP request or an MCP tool call names a model id that does not exist
- **THEN** the error code is `MODEL_NOT_FOUND`
- **AND** `details.available` lists the id and name of every model the caller may read
- **AND** the hint says how to list models

#### Scenario: AC-5 One error shape

- **WHEN** any HTTP endpoint or MCP tool of the workspace returns an error
- **THEN** the body validates against `schemas/errors/error.json`

#### Scenario: AC-6 Older handshake gets a hint

- **WHEN** an MCP client sends a request with an older protocol revision or envelope
- **THEN** the error hint names MCP revision 2026-07-28 and the official TypeScript SDK
