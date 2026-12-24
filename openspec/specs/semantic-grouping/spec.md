# semantic-grouping Specification

## Purpose

Store group membership independently of layout and trace inherited requirements across views.

## Requirements

### Requirement: Inherited requirements

The workspace SHALL ensure that when a requirement applies to a group, all members including nested members see it once with its source.

#### Scenario: AC-6 Inherited requirements

- **WHEN** a requirement applies to a group
- **THEN** all members including nested members see it once with its source

### Requirement: Shared membership

The workspace SHALL ensure that when a member appears on another view, the same grouping applies.

#### Scenario: AC-7 Shared membership

- **WHEN** a member appears on another view
- **THEN** the same grouping applies

### Requirement: Reject cycles

The workspace SHALL ensure that when a proposal creates a membership cycle, the user gets a structured error.

#### Scenario: AC-8 Reject cycles

- **WHEN** a proposal creates a membership cycle
- **THEN** the user gets a structured error
