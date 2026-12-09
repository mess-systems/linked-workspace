# type-catalog Specification

## Purpose

Acceptance scenarios of `lw-chg-015-self-describing-catalog` for `type-catalog`. Source requirements: LW-FR-AGT-020. Ids are stable; tests carry `[lw-chg-015-self-describing-catalog/AC-n]` in the title.

## Requirements

### Requirement: Type catalog

The workspace SHALL behave as described in the scenarios below (LW-FR-AGT-020).

#### Scenario: AC-1 Describe a type

- **WHEN** an agent calls `describe_type` for `NODE`
- **THEN** the result has label, layer, allowed relations with direction, property keys with allowed values, default size and an example
- **AND** a JSON Schema test pins the shape

#### Scenario: AC-2 Unknown vocabulary value

- **WHEN** an agent adds an element with an unknown `cloud.kind`
- **THEN** the operation fails with `VALIDATION_FAILED` and `details.allowed` lists the allowed values

#### Scenario: AC-3 Model from the catalog alone

- **WHEN** a test builds a model only from `describe_type` output and default sizes
- **THEN** the model passes `validate:archjson`
- **AND** layout validation reports no `TITLE_CLIPPED`

#### Scenario: AC-4 Registry coverage

- **WHEN** the registry fixture test runs
- **THEN** it covers at least one kind from each layer

#### Scenario: AC-5 Compact catalog in the snapshot

- **WHEN** an agent calls `canvas_snapshot`
- **THEN** the catalog lists each type with its label and layer and tells the caller to use `describe_type` for details
