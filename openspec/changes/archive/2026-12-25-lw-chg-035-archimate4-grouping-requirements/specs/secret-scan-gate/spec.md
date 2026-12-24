## ADDED Requirements

### Requirement: Scan names

The workspace SHALL ensure that when an agent submits a secret in an element name, SECRET_DETECTED is returned and no proposal exists.

#### Scenario: AC-17 Scan names

- **WHEN** an agent submits a secret in an element name
- **THEN** SECRET_DETECTED is returned and no proposal exists
