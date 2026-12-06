# write-path Specification

## Purpose

Acceptance scenarios of `lw-chg-012-one-write-path` for `write-path`. Source requirements: LW-FR-AGT-015, LW-FR-EDT-010, LW-FR-AGT-006, LW-FR-REV-005. Ids are stable; tests carry `[lw-chg-012-one-write-path/AC-n]` in the title.

## Requirements

### Requirement: Write path

The workspace SHALL behave as described in the scenarios below (LW-FR-AGT-015, LW-FR-EDT-010, LW-FR-AGT-006, LW-FR-REV-005).

#### Scenario: AC-1 Import is visible in an open tab

- **WHEN** a model is open in a browser tab and a person's client sends `POST /api/models/:id/import` with a valid document
- **THEN** the tab shows the new document without a reload
- **AND** the response has `applied: "room"` and the new revision

#### Scenario: AC-2 Stale If-Match is refused

- **WHEN** a write is sent with an `If-Match` revision older than the current one
- **THEN** the response is `409` with code `CONFLICT` and the current revision
- **AND** neither the file nor the room changes

#### Scenario: AC-3 Write without an open room

- **WHEN** no tab has the model open and a valid `PUT` arrives
- **THEN** the response has `applied: "file"`
- **AND** opening the model shows the new document

#### Scenario: AC-4 Same result from every path

- **WHEN** the same document is applied once as an accepted proposal and once as an HTTP import on two copies of a model
- **THEN** the persisted documents are equal
- **AND** each write adds one history entry and one audit entry

#### Scenario: AC-5 Export over HTTP

- **WHEN** a client requests export as `archjson`, `markdown` and `png`
- **THEN** the `.archjson` passes `validate:archjson`
- **AND** the Markdown contains the view name
- **AND** the PNG is a non-empty image
