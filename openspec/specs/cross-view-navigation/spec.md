# cross-view-navigation Specification

## Purpose

Show all views containing an element and explore its model-wide connections without editing shared data.

## Requirements

### Requirement: Where used

The workspace SHALL ensure that when an element appears on three views, all three views offer jumps.

#### Scenario: AC-14 Where used

- **WHEN** an element appears on three views
- **THEN** all three views offer jumps

### Requirement: Neighbourhood

The workspace SHALL ensure that when a user chooses depth one, the result shows direct neighbours and all connections between included elements.

#### Scenario: AC-15 Neighbourhood

- **WHEN** a user chooses depth one
- **THEN** the result shows direct neighbours and all connections between included elements
