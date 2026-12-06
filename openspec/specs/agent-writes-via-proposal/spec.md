# agent-writes-via-proposal Specification

## Purpose

Acceptance scenarios of `lw-chg-012-one-write-path` for `agent-writes-via-proposal`. Source requirements: LW-FR-AGT-015, LW-FR-EDT-010, LW-FR-AGT-006, LW-FR-REV-005. Ids are stable; tests carry `[lw-chg-012-one-write-path/AC-n]` in the title.

## Requirements

### Requirement: Agent writes via proposal

The workspace SHALL behave as described in the scenarios below (LW-FR-AGT-015, LW-FR-EDT-010, LW-FR-AGT-006, LW-FR-REV-005).

#### Scenario: AC-6 Agent write over REST is refused

- **WHEN** in `no-auth` mode a REST client without the UI session sends `PUT`, `save` or `import`
- **THEN** the response is `403` with code `AGENT_WRITE_REQUIRES_PROPOSAL` and a hint that names `canvas_act`
- **AND** the model file and the room are unchanged
- **AND** the denial is in the audit log with principal kind `agent`

#### Scenario: AC-7 Agent cannot decide over REST

- **WHEN** in `no-auth` mode a REST client without the UI session accepts or rejects a proposal
- **THEN** the response is `403`
- **AND** the proposal stays open
- **AND** the denial is in the audit log

#### Scenario: AC-8 The browser UI still works

- **WHEN** a person uses the editor in `no-auth` mode with no extra setup
- **THEN** save, import, accept and reject work as before
