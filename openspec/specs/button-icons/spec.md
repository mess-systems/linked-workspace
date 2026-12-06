# button-icons Specification

## Purpose

Acceptance scenarios of `lw-chg-018-button-icons` for `button-icons`. Source requirements: LW-FR-EDT-002. Ids are stable; tests carry `[lw-chg-018-button-icons/AC-n]` in the title.

## Requirements

### Requirement: Button icons

The workspace SHALL behave as described in the scenarios below (LW-FR-EDT-002).

#### Scenario: AC-1 Top bar icons

- **WHEN** the editor opens at 1280x720
- **THEN** the saved state shows a check mark, Import an upload arrow, Export a download arrow and a chevron, and Agent a robot, each next to its label as in LW-UI-023

#### Scenario: AC-2 Accessible names do not change

- **WHEN** a screen reader user moves through the top bar
- **THEN** each button has the same accessible name as before
- **AND** every icon is hidden from assistive technology

#### Scenario: AC-3 Other buttons follow the frames

- **WHEN** the editor shows a text button that has an icon in a frame of the page
- **THEN** the button shows that icon next to its label

#### Scenario: AC-4 Top bar fits

- **WHEN** the editor opens at 1024x640 in English, Russian and Chinese
- **THEN** the top bar has no horizontal overflow and every button is inside the window

#### Scenario: AC-5 Licence notice

- **WHEN** a reader opens `NOTICE`
- **THEN** it names Lucide, its ISC licence and the copyright line
