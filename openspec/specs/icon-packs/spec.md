# icon-packs Specification

## Purpose

Acceptance scenarios of `lw-chg-020-canvas-type-icons` for `icon-packs`.
Ids are stable; tests carry `[lw-chg-020-canvas-type-icons/AC-n]` in the title.

## Requirements

### Requirement: Vendor icons are data, not code

The renderer SHALL resolve node icons from icon-pack manifests (data files), never from hardcoded
vendor artwork in renderer sources.

#### Scenario: AC-1 Pack manifest loads and validates

- **WHEN** the workspace starts with icon packs under the packs directory
- **THEN** each manifest validates against the pack schema (id, license, source URL, entries)
- **AND** an invalid manifest is skipped with a logged warning, never crashes startup

#### Scenario: AC-2 Matching element renders the pack icon

- **WHEN** an element carries properties matching a pack entry (provider + kind/type)
- **THEN** the canvas and the headless PNG export draw the pack SVG for that node
- **AND** the icon scales with the node and stays inside its bounds at all viewports

#### Scenario: AC-3 Fallback without a match

- **WHEN** no pack entry matches an element
- **THEN** the existing shape/type icon is used unchanged
- **AND** removing all packs leaves rendering identical to today (regression e2e)

#### Scenario: AC-4 Adding a pack requires no code change

- **WHEN** a new pack directory with manifest + SVGs is added and the workspace restarts
- **THEN** matching elements render the new icons without any source change
- **AND** an e2e fixture pack proves the data-only path

#### Scenario: AC-5 Licensing metadata is mandatory

- **WHEN** a pack manifest lacks license or source URL
- **THEN** the pack is rejected at load with a clear warning
- **AND** the Library panel lists loaded packs with their license and source
