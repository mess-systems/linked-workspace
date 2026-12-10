# opa-decision-audit Specification

## Purpose

Acceptance scenarios of `lw-chg-023-opa-decision-logs-to-audit` for `opa-decision-audit`.
Ids are stable; tests carry `[lw-chg-023-opa-decision-logs-to-audit/AC-n]` in the title.

## Requirements

### Requirement: Decision logs land in the workspace audit

The workspace SHALL append OPA decision-log uploads to its audit log, correlated by decision_id and free of model bodies and secrets.

#### Scenario: AC-1 Upload appends correlated audit records

- **WHEN** OPA uploads a decision batch with the shared secret
- **THEN** each decision appends an audit record with `decision_id`, principal, action, result and reason/rule codes
- **AND** the app-side denial record for the same request carries the same `decision_id`

#### Scenario: AC-2 No prompts, bodies or secrets in the log

- **WHEN** a decision whose input contained model text or a secret is uploaded
- **THEN** the stored audit line contains neither the model body nor the secret value
- **AND** a test greps the log for the planted strings and finds nothing

#### Scenario: AC-3 Endpoint is fail-closed on auth

- **WHEN** an upload arrives with a missing or wrong secret
- **THEN** the endpoint answers 403 and appends nothing
- **AND** the denial itself is audited without the secret value

#### Scenario: AC-4 Backup covers the correlated log

- **WHEN** the workspace DATA_DIR is backed up per docs/deployment.md
- **THEN** the audit file including decision_id records is inside DATA_DIR
- **AND** docs/deployment.md names OPA_DECISION_SECRET among the secrets to set
