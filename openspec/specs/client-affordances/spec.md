# client-affordances Specification

## Purpose

Acceptance scenarios of `lw-chg-024-opa-client-affordances` for `client-affordances`.
Ids are stable; tests carry `[lw-chg-024-opa-client-affordances/AC-n]` in the title.

## Requirements

### Requirement: Affordances come from the server policy seam

The client SHALL disable write actions from a server-computed affordance snapshot with localized reasons, without a hardcoded write-action list.

#### Scenario: AC-1 Snapshot drives disabled actions

- **WHEN** a session loads with a principal whose policy denies some write actions
- **THEN** the client disables exactly those actions with localized reasons from the snapshot
- **AND** the hardcoded WRITE_ACTION_IDS list no longer exists in the client source

#### Scenario: AC-2 Snapshot refreshes on policy or model change

- **WHEN** the policy outcome for an action changes (model revision or policy update)
- **THEN** the SSE channel delivers a new affordance snapshot and the client updates without reload
- **AND** an e2e pins the transition at three viewports

#### Scenario: AC-3 Read-only mode unchanged in behavior

- **WHEN** the session is read-only per LW-FR-EDT-009
- **THEN** every write action is disabled with an accessible reason, as before
- **AND** the existing lw-chg-002 e2e stays green

#### Scenario: AC-4 No new dependency, wasm deferred by decision

- **WHEN** the change closes out
- **THEN** package.json gains no runtime dependency
- **AND** DECISIONS-NIGHT records the wasm deferral with the measured-need condition
- **AND** manual-only: verified by lockfile diff and the decision entry in the report
