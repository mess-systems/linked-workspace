# editor-inspector Specification

## Purpose

Editing element and relation attributes in the right dock for one or several selected objects. Source requirement: LW-FR-EDT-006.

## Requirements

### Requirement: Element and relation inspector

The editor SHALL provide an inspector that edits the name, description, documentation, type, labels and properties of the selected element or relation, as required by LW-FR-EDT-006.

#### Scenario: AC-1 Rename in the inspector

- **WHEN** the user changes the name of the selected element in the inspector
- **THEN** the new name is visible on the canvas and stored in the saved element

#### Scenario: AC-2 Rename a relation in the inspector

- **WHEN** the user changes the name of the selected relation in the inspector
- **THEN** the new name is visible on the canvas and stored in the saved relation

#### Scenario: AC-3 Type outside the catalog

- **WHEN** the user enters a type that is not in the active catalog
- **THEN** the inspector does not save the type and shows why

#### Scenario: AC-4 Description, documentation, labels and properties

- **WHEN** the user edits the description, documentation, labels or properties of the selected element or relation in the inspector
- **THEN** the new values are stored in the saved object

#### Scenario: AC-5 Type from the catalog

- **WHEN** the user sets the type of the selected element or relation to a type that is in the active catalog
- **THEN** the inspector saves the type

#### Scenario: AC-6 Several objects selected

- **WHEN** the user selects several objects
- **THEN** the inspector shows how many are selected
- **AND** mixed values are shown as mixed

#### Scenario: AC-7 Shared field of several selected objects

- **WHEN** the user edits a field that has the same value on every selected object
- **THEN** the new value is stored on each of those objects

### Requirement: Consistent inspection

The workspace SHALL ensure that when an agent reads effective requirements, the result agrees with the inspector.

#### Scenario: AC-9 Consistent inspection

- **WHEN** an agent reads effective requirements
- **THEN** the result agrees with the inspector
