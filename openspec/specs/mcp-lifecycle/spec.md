# mcp-lifecycle Specification

## Purpose

Acceptance scenarios of `lw-chg-013-mcp-lifecycle-and-full-snapshot` for `mcp-lifecycle`. Source requirements: LW-FR-AGT-016, LW-FR-AGT-017. Ids are stable; tests carry `[lw-chg-013-mcp-lifecycle-and-full-snapshot/AC-n]` in the title.

## Requirements

### Requirement: Mcp lifecycle

The workspace SHALL behave as described in the scenarios below (LW-FR-AGT-016, LW-FR-AGT-017).

#### Scenario: AC-1 Full snapshot

- **WHEN** an agent calls `canvas_snapshot` on a fixture with relation labels, element tags and documentation, and containers
- **THEN** the result contains each of those fields
- **AND** the result matches the published snapshot schema

#### Scenario: AC-2 Round-trip

- **WHEN** the round-trip test runs on every fixture in `tools/fixtures/workspace/archjson`
- **THEN** `snapshot`, reconstruct, `snapshot` is byte-stable for the model body
- **AND** the reconstructed document passes `validate:archjson`

#### Scenario: AC-3 Lifecycle over both transports

- **WHEN** an SDK client over stdio and over HTTP calls `list_models`, `get_model`, `validate_operations`, `canvas_act` and `proposal_get` in order
- **THEN** each call succeeds
- **AND** `validate_operations` creates no proposal
- **AND** `proposal_get` reports the proposal as `open`

#### Scenario: AC-4 Dry run creates nothing

- **WHEN** an agent calls `canvas_act` with `dryRun: true`
- **THEN** it receives per-operation results and a preview
- **AND** no proposal file and no proposal audit entry are created

#### Scenario: AC-5 Read-only principal

- **WHEN** a principal with only `read` calls `list_models`, `get_model` and `validate_operations`
- **THEN** the read tools succeed
- **AND** `validate_operations` returns a structured `FORBIDDEN` error

#### Scenario: AC-6 Instructions on initialize

- **WHEN** an MCP client completes initialization
- **THEN** `instructions` is not empty and names the workspace and the propose-then-review workflow
