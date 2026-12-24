# secret-scan-gate

## Purpose

Acceptance scenarios of `lw-chg-034-architecture-knowledge-standards` for the built-in
secret-scan gate on all write paths (issue #127, Pillar 1). Ids AC-3 and AC-12 are stable; tests
carry `[lw-chg-034-architecture-knowledge-standards/AC-n]` in the title.

## Requirements

### Requirement: A deterministic secret-scan gate protects every write path

The system SHALL scan every payload entering the canonical model or the proposal store for
secret patterns (private key headers, high-entropy tokens, cloud/API credential patterns,
inline basic-auth URLs) and SHALL reject payloads containing secrets with structured,
actionable errors that name the offending field path without echoing the secret value.

#### Scenario: AC-3 Write paths reject payloads containing secret patterns

- **WHEN** an agent or person submits a payload containing a private key header, a bearer/API
  token, a credentialed URL, or a high-entropy secret to `validate_operations`, `canvas_act`,
  `canvas_import`, or proposal submission
- **THEN** the payload is rejected with a structured validation error naming the offending
  field path
- **AND** the error message does not echo the secret value

### Requirement: Secret values from infrastructure artifacts are never copied into canon

The ingestion pipeline SHALL never copy secret values from Kubernetes `Secret` manifests or
Compose `environment` blocks into `resourceAttrs`, `properties`, `evidence`, or proposal
output; only names and references are carried.

#### Scenario: AC-12 Secret values in infrastructure artifacts are redacted

- **WHEN** an ingestion adapter processes a Kubernetes `Secret` manifest or a Compose file with
  `environment` blocks containing secret values
- **THEN** only the reference names (not the secret values) appear in `resourceAttrs`,
  `properties`, `evidence`, or the emitted proposal
- **AND** any accidental inline secret causes the secret-scan gate to reject the proposal

### Requirement: Scan names

The workspace SHALL ensure that when an agent submits a secret in an element name, SECRET_DETECTED is returned and no proposal exists.

#### Scenario: AC-17 Scan names

- **WHEN** an agent submits a secret in an element name
- **THEN** SECRET_DETECTED is returned and no proposal exists
