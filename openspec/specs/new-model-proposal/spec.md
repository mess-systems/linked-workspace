# new-model-proposal Specification

## Purpose

Acceptance scenarios of `lw-chg-014-new-model-and-import-proposals` for `new-model-proposal`. Source requirements: LW-FR-AGT-018, LW-FR-AGT-021. Ids are stable; tests carry `[lw-chg-014-new-model-and-import-proposals/AC-n]` in the title.

## Requirements

### Requirement: New model proposal

The workspace SHALL behave as described in the scenarios below (LW-FR-AGT-018, LW-FR-AGT-021).

#### Scenario: AC-1 Create a model through a proposal

- **WHEN** an agent calls `model_create` and a person accepts the proposal
- **THEN** the model exists, appears in navigation, opens in the editor and passes `validate:archjson`

#### Scenario: AC-2 Reject leaves nothing

- **WHEN** a person rejects a `model_create` proposal
- **THEN** no model file and no navigation entry exist

#### Scenario: AC-3 Agent cannot accept its own new model

- **WHEN** an agent principal accepts its own `model_create` proposal
- **THEN** the request is denied and the denial is in the audit log

#### Scenario: AC-4 Created id follows the id rule

- **WHEN** a `model_create` proposal for the name "Payments API" from template `cloud-web-service` is accepted
- **THEN** the model id is `cloud-web-service-payments-api`
