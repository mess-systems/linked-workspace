# Spec Delta: docs-knowledge-layer

## Purpose

Acceptance scenarios of `lw-chg-034-architecture-knowledge-standards` for the `docs/`
architecture knowledge layer linked to the graph (issue #127, Pillar 2). Ids AC-5 through AC-8
are stable; tests carry `[lw-chg-034-architecture-knowledge-standards/AC-n]` in the title.

## ADDED Requirements

### Requirement: ADRs and notes live in docs/ following open standards and link to the graph

The workspace SHALL parse and validate `docs/adr/*.md` following MADR v4.0.0 with a `refs`
frontmatter block, and `docs/notes/*.md` following OKF v0.3 with `x-lw-refs` frontmatter,
without requiring any external database.

#### Scenario: AC-5 Workspace parses MADR ADRs and OKF notes from docs/

- **WHEN** a person adds a Markdown file under `docs/adr/` with MADR v4.0.0 structure and
  `refs: { nodes, views }` frontmatter, or under `docs/notes/` with OKF v0.3 frontmatter
  (`status`, `stale_after`, `sources`, `generated`, `verified`, `x-lw-refs`)
- **THEN** the workspace parses and validates the file without error
- **AND** no external database is required

### Requirement: A deterministic reverse index maps graph nodes and views to linked docs

The workspace SHALL build a bidirectional index from YAML frontmatter refs AND inline
`[[el:id]]` wikilinks, mapping `nodeId` and `viewId` to linked ADRs and notes, and SHALL rebuild
it deterministically from Git files.

#### Scenario: AC-6 Reverse index maps nodes and views to docs and rebuilds deterministically

- **WHEN** the workspace starts or a tracked file changes
- **THEN** the reverse index maps every `nodeId` and `viewId` referenced in frontmatter or
  `[[el:id]]` tokens to the docs that reference them
- **AND** deleting `.lw-cache/` and restarting rebuilds the identical index from Git files alone

### Requirement: Read-only MCP tools expose the docs knowledge layer

The MCP server SHALL expose read-only `doc_list`, `doc_get`, and `doc_search` tools with
optional filtering by `nodeId`, `viewId`, `kind` (`adr | note`), and `status`, surfacing OKF
freshness metadata.

#### Scenario: AC-7 Doc tools return linked docs with freshness metadata

- **WHEN** an agent calls `doc_list`, `doc_get`, or `doc_search` with optional filters
- **THEN** the tool returns the matching ADRs and notes linked to the given element or view
- **AND** each note surfaces its OKF freshness metadata (`status`, `stale_after`, `verified`)
- **AND** `impact_analysis` includes linked docs for impacted nodes

### Requirement: Agent doc mutations go through proposal staging and secret-scan

Agent-authored additions or updates to `docs/` SHALL route through the proposal review path
with the secret-scan gate enforced; direct unreviewed writes to `docs/` over MCP SHALL be
rejected.

#### Scenario: AC-8 Agent doc writes require proposal review and pass secret-scan

- **WHEN** an agent attempts to create or update a file under `docs/` via MCP
- **THEN** the change is staged as a proposal for human review, not written directly
- **AND** the proposal payload passes the secret-scan gate before it is stored
- **AND** a direct unreviewed write to `docs/` is rejected
