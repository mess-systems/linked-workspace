# import-proposal Specification

## Purpose

Acceptance scenarios of `lw-chg-014-new-model-and-import-proposals` for `import-proposal`. Source requirements: LW-FR-AGT-018, LW-FR-AGT-021. Ids are stable; tests carry `[lw-chg-014-new-model-and-import-proposals/AC-n]` in the title.

## Requirements

### Requirement: Import proposal

The workspace SHALL behave as described in the scenarios below (LW-FR-AGT-018, LW-FR-AGT-021).

#### Scenario: AC-5 Large import is one proposal

- **WHEN** an agent proposes a document of 300 elements as an import
- **THEN** one proposal with a preview is created
- **AND** accept applies the whole document and reject changes nothing

#### Scenario: AC-6 Import over an open tab

- **WHEN** a person accepts an import proposal while the model is open in another tab
- **THEN** that tab shows the new document without a reload

#### Scenario: AC-7 Stale import

- **WHEN** the model changes after an import proposal was created and a person tries to accept it
- **THEN** accept is refused with code `STALE_PROPOSAL` and a hint to take a new snapshot

#### Scenario: AC-8 Diff summary in the panel

- **WHEN** a person opens an import or new-model proposal in the review panel
- **THEN** the panel shows the title and the counts of added, changed and removed elements, relations and views as in LW-UI-024

#### Scenario: AC-9 Size limit

- **WHEN** an agent proposes an import larger than the configured limit
- **THEN** no proposal is created and the error code `TOO_LARGE` names the limit
