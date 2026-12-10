# add-element-set Specification

## Purpose

Acceptance scenarios of `lw-chg-027-add-element-set` for `add-element-set`.
Ids are stable; tests carry `[lw-chg-027-add-element-set/AC-n]` in the title.

## Requirements

### Requirement: add_element and update_element share one set contract

The workspace SHALL validate and apply `set` identically for add_element and update_element.

#### Scenario: AC-1 properties survive accept

- **WHEN** a proposal adds an element with `set.properties` and a human accepts it
- **THEN** the stored element carries exactly those properties
- **AND** the proposal preview shows them as well

#### Scenario: AC-2 set validation is shared

- **WHEN** add_element carries a set with a non-whitelisted key
- **THEN** validation fails with the same message as update_element would
- **AND** a valid set (properties/tags/description/name) passes for both operations

#### Scenario: AC-3 update_element regression

- **WHEN** update_element sets properties on an existing element and a human accepts
- **THEN** the properties are stored unchanged (previous behavior preserved)

#### Scenario: AC-4 persisted properties resolve pack icons

- **WHEN** the accepted element's properties match a loaded pack entry (provider + kind)
- **THEN** resolvePackIcon returns that entry's asset for the element
- **AND** an unmatched element still falls back to the shape/type icon

#### Scenario: AC-5 headless CLI loads packs

- **WHEN** the CLI renders a model whose properties match a pack entry
- **THEN** the PNG contains the pack icon (differs from rendering with an empty packs dir)
- **AND** `--packs-dir` selects the packs directory, defaulting to the workspace public packs
