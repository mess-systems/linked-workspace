# proposal-review Specification

## Purpose

How a person reviews a proposal that arrived over MCP: sees its source, accepts all of it or rejects it, and is told when it is stale. Source requirements: LW-FR-REV-005, LW-FR-REV-006, LW-FR-AGT-013 (display of provenance), LW-FR-ACC-008 (kinds of principal). Scenario ids continue the numbering of `mcp-canvas-server` in this change. A former draft scenario AC-10 (accept selected operations) moved to `lw-chg-009-proposal-partial-accept` as AC-1; the id AC-10 is not reused in this change.

## Requirements

### Requirement: A person sees where a proposal came from

The editor SHALL list proposals that arrived over MCP with author, client, reason, evidence, confidence and a diff, as required by LW-FR-REV-005 and LW-FR-AGT-013.

#### Scenario: AC-9 Reviewer sees provenance

- **WHEN** a proposal with a reason, evidence and a confidence of 0.8 arrives
- **THEN** the proposal list shows the agent, the client name, the reason, each evidence item and the confidence as plain text, next to a diff

### Requirement: Only a person decides

Only a `human` principal with write access SHALL accept or reject a proposal, as required by LW-FR-REV-005 and LW-FR-REV-002.

#### Scenario: AC-11 Reject

- **WHEN** a reviewer rejects a proposal
- **THEN** the model stays byte for byte as before the proposal

#### Scenario: AC-12 Agent cannot accept

- **WHEN** an agent principal tries to accept its own proposal
- **THEN** the request is denied and the denial is in the audit log

### Requirement: A proposal built on an old revision is not applied blindly

A proposal whose base revision is older than the model SHALL be marked stale and SHALL NOT be accepted, as required by LW-FR-REV-006.

#### Scenario: AC-13 Stale proposal

- **WHEN** a person saves a change to the model after an agent created a proposal from an earlier revision
- **THEN** the proposal is marked stale and its accept button explains that a new proposal is needed
#### Scenario: AC-14 Accept the whole proposal

- **WHEN** a reviewer with write access accepts a proposal of three operations
- **THEN** every operation appears on the canvas and in the saved file, and the saved file passes the schema
- **AND** the audit log records the agent that proposed and the person who accepted

### Requirement: A person can accept selected operations

A `human` principal with write access SHALL be able to accept selected operations of a proposal, as required by LW-FR-REV-007.

#### Scenario: AC-1 Accept selected operations

- **WHEN** a reviewer with write access accepts two of the three operations of a proposal
- **THEN** only those two appear on the canvas and in the saved file, and the saved file passes the schema
- **AND** the audit log records the agent that proposed and the person who accepted
- **AND** an operation that refers to an element created by an unselected operation cannot be selected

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

### Requirement: Re-import

The workspace SHALL ensure that when an upstream requirement changes, a proposed update awaits human acceptance.

#### Scenario: AC-12 Re-import

- **WHEN** an upstream requirement changes
- **THEN** a proposed update awaits human acceptance
