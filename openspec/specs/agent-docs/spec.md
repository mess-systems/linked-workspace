# agent-docs Specification

## Purpose

Acceptance scenarios of `lw-chg-017-agent-docs-and-conformance` for `agent-docs`. Source requirements: LW-FR-AGT-005, LW-FR-AGT-001, LW-FR-AGT-017. Ids are stable; tests carry `[lw-chg-017-agent-docs-and-conformance/AC-n]` in the title.

## Requirements

### Requirement: Agent docs

The workspace SHALL behave as described in the scenarios below (LW-FR-AGT-005, LW-FR-AGT-001, LW-FR-AGT-017).

#### Scenario: AC-1 Docs cover every tool

- **WHEN** the docs test runs
- **THEN** every tool name from `tools/list` appears in `docs/agents.md`

#### Scenario: AC-2 Preview is throwaway, stated

- **WHEN** a reader opens the README MCP section
- **THEN** it says that the preview data directory is temporary and how to keep a workspace

#### Scenario: AC-3 Agent off explains itself

- **WHEN** a person clicks Agent with `llm: off`
- **THEN** the not-configured state of LW-UI-005 opens and names the settings to provide, with a link to the docs

#### Scenario: AC-4 Render a view

- **WHEN** an agent calls `render_png` for a view
- **THEN** it receives a non-empty PNG of that view

#### Scenario: AC-5 Conformance fixture in CI

- **WHEN** CI renders the conformance fixture
- **THEN** the run fails when the PNG differs beyond the threshold
- **AND** `validate:archjson` passes on the golden document

#### Scenario: AC-6 JSON output

- **WHEN** a person runs `validate:archjson`, `render:fixture` or an `export:*` command with `--json`
- **THEN** the output is one JSON object that matches the documented fields
