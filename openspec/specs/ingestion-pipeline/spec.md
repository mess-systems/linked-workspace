# ingestion-pipeline

## Purpose

Acceptance scenarios of `lw-chg-034-architecture-knowledge-standards` for the read-only
artifact ingestion pipeline (issue #127, Pillar 3). Ids AC-9 through AC-11 and AC-13 are
stable; tests carry `[lw-chg-034-architecture-knowledge-standards/AC-n]` in the title.

## Requirements

### Requirement: A read-only IngestAdapter contract normalizes artifacts into proposal payloads

The CLI SHALL define a read-only `IngestAdapter` interface and a shared ingestion runner that
match candidates against an existing L0 model, compute a deterministic delta, run the
secret-scan gate, and emit a standard `Proposal` payload with non-empty `evidence[]` on every
generated operation.

#### Scenario: AC-9 Ingestion runner emits a valid proposal with evidence, read-only

- **WHEN** a person runs `mess-arch ingest --adapter <name> --input <path> --out <proposal.json>`
- **THEN** the adapter reads the input file strictly read-only (the file is unchanged)
- **AND** the runner emits a valid `Proposal` JSON payload at `--out`
- **AND** every generated operation carries a non-empty `evidence[]` pointing to the source
  artifact
- **AND** the canonical L0 model is not modified directly

#### Scenario: AC-10 Re-running an adapter against an existing model emits only genuine deltas

- **WHEN** a person runs an adapter against an existing model that already contains elements
  matching the artifact's deterministic keys (stable ID + `resourceAttrs`)
- **THEN** unchanged elements are deduplicated deterministically and produce no operations
- **AND** only genuine additions, updates, or removals (drift) appear as proposal operations

### Requirement: Three reference adapters cover Compose, Kubernetes, and lineage artifacts

The system SHALL ship three reference adapters -- Docker Compose, Kubernetes YAML, and
OpenLineage/OpenMetadata JSON -- that populate OTel `resourceAttrs`, `externalRefs[]`, and
`evidence[]`, and pass through the secret-scan gate.

#### Scenario: AC-11 All three reference adapters pass end-to-end fixture tests

- **WHEN** a person runs the `compose`, `k8s`, and `lineage` adapters against their respective
  fixture files
- **THEN** each adapter emits a valid proposal with populated `resourceAttrs` (OTel SemConv),
  `externalRefs[]`, and `evidence[]`
- **AND** each proposal passes through the secret-scan gate before being written

### Requirement: Existing import:compose is consolidated onto the new adapter contract

The existing `import:compose` logic SHALL be refactored onto the `IngestAdapter` contract with
no duplicated compose parser left behind.

#### Scenario: AC-13 import:compose delegates to the IngestAdapter pipeline

- **WHEN** a person runs `mess-arch import:compose` after this change
- **THEN** the command delegates to the same ingestion pipeline as `mess-arch ingest --adapter
  compose`
- **AND** no separate, duplicated compose parsing logic remains in the codebase

### Requirement: Submit for review

The workspace SHALL ensure that when a user submits ingest output to a running server, a pending proposal appears and the model stays unchanged until acceptance.

#### Scenario: AC-18 Submit for review

- **WHEN** a user submits ingest output to a running server
- **THEN** a pending proposal appears and the model stays unchanged until acceptance
