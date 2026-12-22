# Spec Delta: service-catalog-metadata

## Purpose

Acceptance scenarios of `lw-chg-034-architecture-knowledge-standards` for standards-aligned
service-catalog metadata on canonical L0 elements (issue #127, Pillar 1). Ids AC-1 and AC-2 are
stable; tests carry `[lw-chg-034-architecture-knowledge-standards/AC-n]` in the title.

## ADDED Requirements

### Requirement: L0 elements carry standards-aligned service-catalog metadata

The canonical L0 schema SHALL accept optional `owner`, `lifecycle`, `trustBoundary`,
`resourceAttrs`, `externalRefs`, and `evidence[]` fields on elements, aligned with Backstage
catalog, OpenTelemetry Resource SemConv, and W3C PROV-O, while remaining backward-compatible
with all existing `.archjson` fixtures.

#### Scenario: AC-1 Schema validates new metadata fields and remains backward-compatible

- **WHEN** a `.archjson` file declares an element with `owner`, `lifecycle`, `trustBoundary`,
  `resourceAttrs`, `externalRefs`, and `evidence[]` fields
- **THEN** the file validates against `schemas/archjson/1.json`
- **AND** every existing `.archjson` fixture and template still validates unchanged

### Requirement: Proposal evidence flows into canonical L0 on acceptance

The `EvidenceItem` type in the proposal flow SHALL be unified with the canonical L0 `evidence[]`
schema, and accepting a proposal SHALL preserve `evidence[]`, `externalRefs[]`, and
`resourceAttrs` on the target element.

#### Scenario: AC-2 Accepting a proposal preserves metadata on the target element

- **WHEN** a person accepts a proposal whose operations carry `evidence[]`, `externalRefs[]`,
  or `resourceAttrs`
- **THEN** the accepted element in the canonical model carries those fields with their values
  intact
- **AND** the `EvidenceItem` shape matches the canonical `evidence[]` schema (no separate
  divergent type)
