# Spec Delta

## Purpose

How the editor presents and enforces read-only access in the user interface. Source requirement: LW-FR-EDT-009.

## ADDED Requirements

### Requirement: Read-only mode in the editor

In read-only mode the editor SHALL make every write action unavailable, SHALL show the reason for each one, and SHALL name the mode in the status bar, as required by LW-FR-EDT-009.

#### Scenario: Create element in read-only mode

- **WHEN** a user without write access activates the create-element button
- **THEN** no write is performed and the button exposes an accessible name and a reason text

#### Scenario: Status bar names the mode

- **WHEN** the editor opens a view in read-only mode
- **THEN** the status bar shows that the view is read-only
