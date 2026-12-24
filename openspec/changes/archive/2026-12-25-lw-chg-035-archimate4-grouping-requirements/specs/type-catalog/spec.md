## ADDED Requirements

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
