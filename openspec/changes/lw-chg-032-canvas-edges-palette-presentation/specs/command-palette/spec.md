# Spec Delta: command-palette

## Purpose

Acceptance scenarios of `lw-chg-032-canvas-edges-palette-presentation` for the Ctrl+K command palette: group header fix, keycap preservation, and templates as a searchable palette step. Source: maintainer feedback of 2026-12-21 (issue #120, section E). Related requirements: LW-FR-EDT-002, LW-FR-I18N-004. Ids PAL-1 to PAL-5 and TPL-1 to TPL-7 are stable; tests carry `[lw-chg-032/PALETTE-n]` and `[lw-chg-032/TEMPLATE-n]` in the title.

## ADDED Requirements

### Requirement: Palette group headers and keycaps

The command palette SHALL show each group title exactly once in `GROUP_ORDER` sequence, and SHALL preserve `<kbd>` keycaps when translations are applied.

#### Scenario: PAL-1 Each group title appears once

- **WHEN** the palette opens
- **THEN** each group title appears once, in the order Tools, File, View and navigate, Agent

#### Scenario: PAL-2 Filtered rows stay grouped

- **WHEN** the person types a filter
- **THEN** the remaining rows are still grouped with one title per group

#### Scenario: PAL-3 Keyboard navigation follows display order

- **WHEN** the person presses the down arrow
- **THEN** the highlight moves through the rows in the order they are shown

#### Scenario: PAL-4 Footer keycaps visible in all locales

- **WHEN** the palette footer is shown in each language
- **THEN** the keycaps for move, run and close are visible next to their text

#### Scenario: PAL-5 View menu keycaps visible in all locales

- **WHEN** the view menu is opened
- **THEN** Grid, Snap and Map show their keycaps in each language

### Requirement: Templates through the command palette

Template browsing and creation SHALL move into the Ctrl+K command palette as a searchable step. The Models three-dot menu SHALL be removed completely.

#### Scenario: TPL-1 Template list is fully visible

- **WHEN** the person presses Ctrl+K and chooses New from template
- **THEN** a list of templates appears with a search field, fully visible at 1280x720, 1024x640 and 1280x557

#### Scenario: TPL-2 Type and Enter creates from template

- **WHEN** they type part of a template name and press Enter
- **THEN** a model is created from that template and opened

#### Scenario: TPL-3 Escape navigates back

- **WHEN** they press Escape in the template step
- **THEN** they return to the command list; Escape again closes the palette

#### Scenario: TPL-4 No duplicate templates

- **WHEN** there is one template
- **THEN** it is listed once

#### Scenario: TPL-5 Language switch updates without duplicates

- **WHEN** the language is switched
- **THEN** template names update without duplicates

#### Scenario: TPL-6 Service unavailable shows a plain message

- **WHEN** the template service is unavailable
- **THEN** the palette shows a plain message and stays usable

#### Scenario: TPL-7 Models header has Refresh only

- **WHEN** the Models header is shown
- **THEN** it has Refresh only, no three-dot button exists, and no text is cut off at the sidebar edge
