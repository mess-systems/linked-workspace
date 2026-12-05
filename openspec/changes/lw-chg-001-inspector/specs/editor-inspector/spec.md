# Spec Delta

## Purpose

Editing element and relation attributes in the right dock for one or several selected objects. Source requirement: LW-FR-EDT-006.

## ADDED Requirements

### Requirement: Element and relation inspector

The editor SHALL provide an inspector that edits the name, description, documentation, type, labels and properties of the selected element or relation, as required by LW-FR-EDT-006.

#### Scenario: Rename in the inspector

- **WHEN** the user changes the name of the selected element in the inspector
- **THEN** the new name is visible on the canvas and stored in the saved element

#### Scenario: Type outside the catalog

- **WHEN** the user enters a type that is not in the active catalog
- **THEN** the inspector does not save the type and shows why
