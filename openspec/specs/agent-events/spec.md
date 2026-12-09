# agent-events Specification

## Purpose

Acceptance scenarios of `lw-chg-016-agent-events-and-idempotency` for `agent-events`. Source requirements: LW-FR-AGT-017. Ids are stable; tests carry `[lw-chg-016-agent-events-and-idempotency/AC-n]` in the title.

## Requirements

### Requirement: Agent events

The workspace SHALL behave as described in the scenarios below (LW-FR-AGT-017).

#### Scenario: AC-1 Same key, one proposal

- **WHEN** an agent calls `canvas_act` twice with the same `idempotencyKey` and body
- **THEN** one proposal and one audit entry exist
- **AND** both calls return the same proposal id

#### Scenario: AC-2 Same key, different body

- **WHEN** an agent repeats an `idempotencyKey` with a different body
- **THEN** the call fails with `CONFLICT`

#### Scenario: AC-3 Decision event

- **WHEN** a person accepts a proposal while an event client listens
- **THEN** the client receives `proposal.decided` within one second

#### Scenario: AC-4 Replay after reconnect

- **WHEN** an event client reconnects with `Last-Event-ID` inside the replay window
- **THEN** it receives every event after that id and none twice

#### Scenario: AC-5 Change event carries the revision

- **WHEN** a write changes a model
- **THEN** `models.changed` carries the new revision and a snapshot at that revision matches the model
