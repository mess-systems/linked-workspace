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

### Requirement: Validate new domains

The workspace SHALL ensure that when a model uses stakeholder, requirement, plateau, work package, capability or process, validation succeeds and the canvas renders the model.

#### Scenario: AC-1 Validate new domains

- **WHEN** a model uses stakeholder, requirement, plateau, work package, capability or process
- **THEN** validation succeeds and the canvas renders the model

### Requirement: Reject removed types

The workspace SHALL ensure that when a removed type is used, validation fails and names it.

#### Scenario: AC-2 Reject removed types

- **WHEN** a removed type is used
- **THEN** validation fails and names it

### Requirement: Select another catalog

The workspace SHALL ensure that when a different catalog is selected, validation and the palette use its entries.

#### Scenario: AC-3 Select another catalog

- **WHEN** a different catalog is selected
- **THEN** validation and the palette use its entries

### Requirement: Single vocabulary

The workspace SHALL ensure that when a user installs the application, only the current catalog ships and removed names have no aliases.

#### Scenario: AC-4 Single vocabulary

- **WHEN** a user installs the application
- **THEN** only the current catalog ships and removed names have no aliases
