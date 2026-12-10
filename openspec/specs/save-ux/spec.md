# save-ux Specification

## Purpose

Acceptance scenarios of `lw-chg-025-save-ux-and-layer-kind-policy` for `save-ux`.
Ids are stable; tests carry `[lw-chg-025-save-ux-and-layer-kind-policy/AC-n]` in the title.

## Requirements

### Requirement: Policy decides by layer kind, not layer name

The policy SHALL evaluate writes by layer kind (base/override), never by literal layer name.

#### Scenario: AC-1 Named override layers are writable by entitled roles

- **WHEN** a human with toBe rights saves edits targeting a named override layer (e.g. 2026-q4)
- **THEN** the policy input carries `layerKind: "override"` and the write is allowed
- **AND** a base-model write by the same human is denied with a localized reason
- **AND** Rego contains no literal layer-name matching

### Requirement: Saving is affordance-gated

The client SHALL gate Save and editing by the write affordance of the current target, with a localized reason.

#### Scenario: AC-2 No unsavable optimistic edits

- **WHEN** the current write target is denied for the principal
- **THEN** Save is disabled with a localized reason and editing controls are gated the same way
- **AND** an e2e pins that no local divergence can accumulate in that state

### Requirement: Change visibility and recovery

The client SHALL show divergence state and changed items, and SHALL offer discard resync and actionable failure recovery.

#### Scenario: AC-3 State chip and changed-items list

- **WHEN** local state diverges from the server revision
- **THEN** the chip shows `Unsaved: N changes` and a list names the changed elements/relations/views
- **AND** after a successful save the chip shows Saved and the list empties

#### Scenario: AC-4 Discard resyncs to the server

- **WHEN** the user presses Discard after a failed save or any divergence
- **THEN** local state equals the server revision, the chip shows Saved, and editing continues
- **AND** an e2e pins recovery without a page reload

#### Scenario: AC-5 Actionable failure toast

- **WHEN** a save fails on policy
- **THEN** the toast shows the localized reason and the target layer, with Retry / Discard /
  Switch-layer actions
- **AND** no dead-end state remains (at least one action always available)

### Requirement: Configuration and reason hygiene

The workspace SHALL validate OPA configuration at startup and SHALL render denial reasons only as localized codes.

#### Scenario: AC-6 Startup OPA validation

- **WHEN** POLICY_MODE=opa and the OPA URL is unreachable or answers non-decision (e.g. 404 at root)
- **THEN** startup logs a clear config error and /ready reports not-ready with the cause
- **AND** the UI shows a config banner instead of silent per-action 403s

#### Scenario: AC-7 Localized reason codes only

- **WHEN** any denial reason renders in any locale
- **THEN** the string comes from the i18n catalogs by code; no raw Rego or English-only strings
- **AND** a test greps client output for Rego source fragments and finds none
