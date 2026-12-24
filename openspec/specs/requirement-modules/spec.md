# requirement-modules Specification

## Purpose

Resolve sets and classes from a requirements package for review and adoption in an architecture model.

## Requirements

### Requirement: Bind a module

The workspace SHALL ensure that when a set is bound to a grouping, members inherit the requirements with module provenance.

#### Scenario: AC-10 Bind a module

- **WHEN** a set is bound to a grouping
- **THEN** members inherit the requirements with module provenance

### Requirement: Adoption

The workspace SHALL ensure that when a project waives a requirement, the reviewer sees the reason, owner and review date.

#### Scenario: AC-11 Adoption

- **WHEN** a project waives a requirement
- **THEN** the reviewer sees the reason, owner and review date

### Requirement: Unknown references

The workspace SHALL ensure that when a package references absent IDs, the user sees missing IDs and no partial import.

#### Scenario: AC-13 Unknown references

- **WHEN** a package references absent IDs
- **THEN** the user sees missing IDs and no partial import
