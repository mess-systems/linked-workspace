# editor-read-only-mode Specification

## Purpose

How the editor presents and enforces read-only access in the user interface. Source requirement: LW-FR-EDT-009.

## Requirements

### Requirement: Read-only mode in the editor

In read-only mode the editor SHALL make every write action unavailable, SHALL show the reason for each one, and SHALL name the mode in the status bar, as required by LW-FR-EDT-009.

#### Scenario: AC-1 Create element in read-only mode

- **WHEN** a user in read-only mode activates the create-element button
- **THEN** no element is created
- **AND** the button has an accessible name and a reason text

#### Scenario: AC-2 Every write action is unavailable and says why

- **WHEN** a user in read-only mode looks at any write action of the editor
- **THEN** the action is unavailable
- **AND** it shows why it is unavailable

#### Scenario: AC-3 Status bar names the mode

- **WHEN** the editor opens a view in read-only mode
- **THEN** the status bar shows that the view is read-only
