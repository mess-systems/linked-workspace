# opa-policy-as-data Specification

## Purpose

Acceptance scenarios of `lw-chg-022-opa-graph-policy-as-data` for `opa-policy-as-data`.
Ids are stable; tests carry `[lw-chg-022-opa-graph-policy-as-data/AC-n]` in the title.

## Requirements

### Requirement: Graph and catalog rules live in Rego with the model as data

The workspace SHALL evaluate graph and catalog policy in OPA with the model and catalog as data.

#### Scenario: AC-1 Rego decides graph rules from model data

- **WHEN** a write action violates an allowed-relation or CIDR/zone rule
- **THEN** the OPA sidecar denies it using `deploy/opa/` Rego with the `.archjson` and catalog as data documents
- **AND** `opa test` in the pinned image passes the policy tests (`bun run test:policies`)
- **AND** the TS hardcoded graph rules are removed, not duplicated

### Requirement: Denials carry explainable reason codes

Every denial SHALL carry a stable reason code and rule id, localized for humans.

#### Scenario: AC-2 Reason at call sites and in the review panel

- **WHEN** a principal is denied at WS join, MCP, proposal decide or settings-auth
- **THEN** the error carries `reason` and `rule` codes
- **AND** the review panel and the editor show the localized reason (en/ru/zh-CN), never raw Rego text

#### Scenario: AC-3 Fail-closed with a reason when OPA is unreachable

- **WHEN** OPA cannot be reached and `OPA_FAIL_OPEN` is not set
- **THEN** the action is denied with reason code `opa-unavailable`, localized
- **AND** with `OPA_FAIL_OPEN=1` the action is allowed and the fallback is audited

#### Scenario: AC-4 Cache never answers for a changed model

- **WHEN** a model revision changes between two identical policy questions
- **THEN** the second question is re-evaluated (cache key includes the revision)
- **AND** a test pins that the stale revision is not served from the TTL cache

#### Scenario: AC-5 Reason codes are localized, Rego text is not UI

- **WHEN** any denial reason is rendered in any locale
- **THEN** the string comes from the i18n catalogs by reason code
- **AND** a test asserts no Rego source text appears in client bundles or panel output

### Requirement: Threat model covers the extended seam

The requirements threat model SHALL carry a row for the data-driven policy seam (LW-NFR-SEC-005).

#### Scenario: AC-6 Threat-model row filed

- **WHEN** the change closes out
- **THEN** mess-systems/requirements `non-functional/sec.md` carries a proposed threat-model row for the data-driven policy seam (LW-NFR-SEC-005)
- **AND** manual-only: verified by the cross-repo PR link in the report
