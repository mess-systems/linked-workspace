# Spec Delta: command-palette

## Purpose

Acceptance scenarios of `lw-chg-032-canvas-edges-palette-presentation` for the Ctrl+K command palette: group header fix, keycap preservation, and templates as a searchable palette step. Source: maintainer feedback of 2026-12-21 (issue #120, section E). Related requirements: LW-FR-EDT-002, LW-FR-I18N-004. Ids AC-1 to AC-12 are stable; tests carry `[lw-chg-032/PALETTE-n]` and `[lw-chg-032/TEMPLATE-n]` in the title.

## ADDED Requirements

### Requirement: Palette group headers and keycaps

The command palette SHALL show each group title exactly once in `GROUP_ORDER` sequence, and SHALL preserve `<kbd>` keycaps when translations are applied.

#### Scenario: AC-1 (PAL-1) Each group title appears once

- **WHEN** the palette opens
- **THEN** each group title appears once, in the order Tools, File, View and navigate, Agent

#### Scenario: AC-2 (PAL-2) Filtered rows stay grouped

- **WHEN** the person types a filter
- **THEN** the remaining rows are still grouped with one title per group

#### Scenario: AC-3 (PAL-3) Keyboard navigation follows display order

- **WHEN** the person presses the down arrow
- **THEN** the highlight moves through the rows in the order they are shown

#### Scenario: AC-4 (PAL-4) Footer keycaps visible in all locales

- **WHEN** the palette footer is shown in each language
- **THEN** the keycaps for move, run and close are visible next to their text

#### Scenario: AC-5 (PAL-5) View menu keycaps visible in all locales

- **WHEN** the view menu is opened
- **THEN** Grid, Snap and Map show their keycaps in each language

### Requirement: Templates through the command palette

Template browsing and creation SHALL move into the Ctrl+K command palette as a searchable step. The Models three-dot menu SHALL be removed completely.

#### Scenario: AC-6 (TPL-1) Template list is fully visible

- **WHEN** the person presses Ctrl+K and chooses New from template
- **THEN** a list of templates appears with a search field, fully visible at 1280x720, 1024x640 and 1280x557

#### Scenario: AC-7 (TPL-2) Type and Enter creates from template

- **WHEN** they type part of a template name and press Enter
- **THEN** a model is created from that template and opened

#### Scenario: AC-8 (TPL-3) Escape navigates back

- **WHEN** they press Escape in the template step
- **THEN** they return to the command list; Escape again closes the palette

#### Scenario: AC-9 (TPL-4) No duplicate templates

- **WHEN** there is one template
- **THEN** it is listed once

#### Scenario: AC-10 (TPL-5) Language switch updates without duplicates

- **WHEN** the language is switched
- **THEN** template names update without duplicates

#### Scenario: AC-11 (TPL-6) Service unavailable shows a plain message

- **WHEN** the template service is unavailable
- **THEN** the palette shows a plain message and stays usable

#### Scenario: AC-12 (TPL-7) Models header has Refresh only

- **WHEN** the Models header is shown
- **THEN** it has Refresh only, no three-dot button exists, and no text is cut off at the sidebar edge
