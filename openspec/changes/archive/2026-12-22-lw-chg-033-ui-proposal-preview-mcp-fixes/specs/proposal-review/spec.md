# Spec Delta: proposal-review

## Purpose

Acceptance scenarios of `lw-chg-033-ui-proposal-preview-mcp-fixes` for the visual
preview of pending proposals in the review UI (issue #125, track B.1 / phase P1,
maintainer report of 2026-12-22). Related requirements: LW-FR-REV-002, LW-FR-REV-005,
LW-FR-AGT-018, LW-FR-AGT-021. Ids AC-4 to AC-5 are stable; tests carry
`[lw-chg-033-ui-proposal-preview-mcp-fixes/AC-n]` in the title. Extends the accepted
`proposal-review` capability: the existing requirements cover provenance, decision
rights, staleness and selective accept; this delta adds the visual preview.

## ADDED Requirements

### Requirement: A person sees a visual preview of a pending proposal

The review panel SHALL show a person a read-only visual preview of the proposed
diagram before they decide, and SHALL restore the live view cleanly afterwards
(LW-FR-REV-002, LW-FR-REV-005, LW-FR-AGT-018, LW-FR-AGT-021).

#### Scenario: AC-4 Selecting a pending proposal shows its diagram preview

- **WHEN** the person selects a pending proposal in the review panel, whether it proposes a new model, an import, or a set of operations
- **THEN** the panel shows a visual diagram preview of the proposed views, clearly marked as a proposal preview and read-only
- **AND** a proposal with several views offers a view switcher
- **AND** a readable list of the proposed added, changed and removed elements, relations and views (names and types, not raw counts) is shown before the accept action

#### Scenario: AC-5 Deselecting the proposal restores the live canvas untouched

- **WHEN** the person deselects the proposal or closes the review panel
- **THEN** the normal live canvas is restored
- **AND** the shared document and the saved model are unchanged by the preview
