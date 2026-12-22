---
status: "proposed"
date: 2026-12-22
decision-makers: maintainer
consulted: coding agents
informed: contributors and coding agents
---

# ADR-023. Architecture knowledge layer and standards-aligned ingestion

## Context and Problem Statement

linked-workspace today is a diagramming canvas with a Markdown wiki. It has no way to carry
service-catalog metadata on model elements (owner, lifecycle, trust boundary, external
references, provenance evidence), no built-in defence against secrets entering the canonical
model, no read-only impact analysis over the dependency graph, no standards-aligned
architecture documentation linked to the graph, and no read-only pipeline that ingests
infrastructure or data-lineage artifacts into proposals. Issue #127 asks to evolve the product
from a diagramming canvas into a Git-native architecture knowledge workspace for both humans
(blog diagrams, blueprints, lightweight service catalog) and agents (grounded context, impact
analysis, artifact ingestion via proposals), anchored on existing open standards rather than
bespoke formats. Related: ADR-006 (single model format), ADR-019 (MCP canvas server),
ADR-022 (presentation layer separation). OpenSpec change:
`lw-chg-034-architecture-knowledge-standards`.

## Decision Drivers

* Anchor on existing open standards (FINOS CALM, MADR, OKF, OpenTelemetry SemConv, Backstage
  catalog, OpenLineage/OpenMetadata, W3C PROV-O) instead of inventing bespoke formats.
* Keep Git files as the sole canonical store; any index or cache is disposable and rebuilds
  deterministically from Git.
* No adapter or LLM may mutate canonical L0 directly; all automated discoveries enter through
  the existing Proposal flow with mandatory `evidence[]` and pass a secret-scan gate.
* No legacy, no dual-DB overengineering: unify existing modules (`pages.ts`, `wikilinks.ts`,
  `import-compose.ts`) onto the new contracts instead of keeping parallel deprecated copies.
* Preserve the strict L0 Semantic Model / L1 Layout / L2 Presentation Profile separation
  (ADR-022).

## Considered Options

* Option A: Replace `archjson` wholesale with FINOS CALM as the canonical format.
* Option B: Keep `schemas/archjson/1.json` as a compact JSON Schema Draft 2020-12 canonical L0
  format, structurally aligned with FINOS CALM v1.3 (`nodes` / `relationships` semantics,
  stable IDs), and add standards-aligned metadata fields plus thin deterministic adapters for
  exchange.
* Option C: Add an external graph or vector database (SurrealDB / Neo4j / Ollama) as the
  knowledge store.

## Decision Outcome

Chosen option: "Option B -- Standards-aligned canonical L0 (keep `archjson`, do not replace
wholesale with FINOS CALM)", because it preserves the existing L0/L1/L2 separation (ADR-022),
keeps Git as the single source of truth, avoids a wholesale format migration, and still aligns
with FINOS CALM semantics so that thin export/import adapters can be added later without
re-architecting the core.

### Key decisions

1. **Canonical L0 metadata fields** (on `schemas/archjson/1.json` elements):
   - `owner`: string, modeled on Backstage `spec.owner`.
   - `lifecycle`: string/enum, modeled on Backstage `spec.lifecycle`
     (`experimental | production | deprecated`).
   - `trustBoundary`: string, a security zone / trust boundary identifier.
   - `resourceAttrs`: key-value map keyed by OpenTelemetry Resource Semantic Conventions
     v1.44.0 (`service.*`, `k8s.*`, `container.*`, `cloud.*`, `vcs.*`) for cross-tool
     correlation and deterministic deduplication.
   - `externalRefs`: array of `{ type, title, url }` shaped like Backstage `metadata.links`,
     where `type` covers `repo | terraform | helm | ansible | docker | openmetadata | runbook |
     dashboard | issue | pr`.
   - `evidence`: array of flat W3C PROV-O-aligned JSON objects (no RDF/JSON-LD):
     `{ source, artifact, observedAt, generatedBy?, verifiedBy?, verifiedAt?, note?,
     confidence? }`. The existing `EvidenceItem` in
     `apps/workspace/src/workspace/proposals.ts` is aligned with this schema so proposal
     evidence flows cleanly into canonical L0 on acceptance.

2. **Git as sole source of truth.** All canonical artifacts (L0 models, L1/L2 views/profiles,
   `docs/adr/`, `docs/notes/`, `proposals/`) are plain text files in Git. Any graph or
   reverse-link index lives in memory or under a disposable, gitignored cache (`.lw-cache/`)
   that rebuilds deterministically from Git files with zero external database dependencies.

3. **Staging-only writes with provenance.** No adapter or LLM may mutate canonical L0 directly.
   All automated discoveries enter through the existing `Proposal` flow
   (`apps/workspace/src/workspace/proposals.ts`) with mandatory `evidence[]` and pass a
   built-in secret-scan gate before acceptance.

4. **Built-in secret-scan gate.** A deterministic secret scanner (high-entropy tokens, private
   key headers, cloud/API credential patterns, inline basic-auth URLs) is enforced inside
   `validate_operations`, `canvas_act`, `canvas_import`, and proposal submission/acceptance
   before any payload is written to canon or stored as a valid proposal. It returns structured,
   actionable validation errors naming the offending field path without echoing the secret
   value.

5. **Docs as code, linked to the graph.** ADRs are stored in `docs/adr/` following MADR v4.0.0
   with a compact YAML frontmatter reference block `refs: { nodes: string[], views: string[] }`.
   Architecture notes are stored in `docs/notes/` following Open Knowledge Format v0.3 with
   YAML frontmatter fields `status`, `stale_after`, `sources`, `generated`, `verified`, and
   `x-lw-refs: { nodes: string[], views: string[] }`. A deterministic reverse index
   (`nodeId -> docs[]`, `viewId -> docs[]`) is built from YAML frontmatter refs AND inline
   `[[el:id]]` wikilinks, rebuilding cleanly from Git files on startup or file change into
   memory / `.lw-cache/`.

6. **Unify existing modules (no legacy duplicates).** The docs knowledge layer extends/unifies
   `apps/workspace/src/workspace/pages.ts` and `apps/workspace/src/workspace/wikilinks.ts`
   (preserving `[[el:id]]` deep-links). The ingestion pipeline refactors
   `packages/arch-cli/src/commands/import-compose.ts` onto the new read-only `IngestAdapter`
   contract rather than maintaining two separate Docker Compose importers.

7. **Read-only artifact ingestion pipeline -> Proposal.** A single read-only adapter contract
   (`IngestAdapter`) normalizes infrastructure artifacts via OTel Resource SemConv and
   data/lineage artifacts via OpenMetadata / OpenLineage, runs the secret-scan gate, and emits
   standard `Proposal` payloads with `evidence[]` and `externalRefs[]` for both initial diagram
   generation and repeat drift checks. Initial build and drift detection use the exact same
   pipeline.

8. **Read-only MCP tools.** `impact_analysis` (upstream/downstream dependency graph with hop
   distance, crossed `trustBoundary` transitions, affected `owner` values, linked `docs/`
   entries) and `doc_list` / `doc_get` / `doc_search` (with filtering by `nodeId`, `viewId`,
   `kind`, `status`) are strictly read-only: no mutations, no proposal creation. Agent-authored
   doc additions/updates route through the proposal review path with secret-scan enforced.

### Consequences

* Good, because anchoring on open standards (FINOS CALM, MADR, OKF, OTel SemConv, Backstage,
  OpenLineage, PROV-O) means the workspace interoperates with the broader tooling ecosystem
  without inventing bespoke formats.
* Good, because Git remains the sole canonical store; the disposable `.lw-cache/` index
  rebuilds deterministically and adds zero external database dependencies.
* Good, because the secret-scan gate prevents credentials from entering the canonical model
  through any write path (manual, MCP, adapter, or proposal).
* Good, because unifying `pages.ts` / `wikilinks.ts` and `import-compose.ts` onto the new
  contracts avoids parallel deprecated copies (ADR-006 "no legacy").
* Bad, because the change is large and touches schema, MCP server, workspace server, CLI, and
  docs; it is split into three pillars across two stages to keep every step reviewable.
* Bad, because full bidirectional exchange with FINOS CALM v1.3, Backstage `catalog-info.yaml`,
  and ArchiMate MEFF XML is deferred to a follow-up issue; this change adds only the metadata
  fields and the read-only ingestion adapters.

### Confirmation

* `openspec validate --strict` passes on `lw-chg-034-architecture-knowledge-standards`.
* `bun run check:all` and `bun run verify` pass cleanly after implementation.
* Unit tests cover: schema validation of the new L0 fields (AC-1), `EvidenceItem` alignment
  (AC-2), the secret-scan gate (AC-3, AC-12), `impact_analysis` (AC-4), MADR + OKF parsing and
  the bidirectional index (AC-5, AC-6), MCP doc tools (AC-7), proposal-gated doc updates
  (AC-8), the adapter contract and drift diff (AC-9, AC-10), and all three reference adapters
  (AC-11, AC-13).
* `scripts/check-forbidden.sh` reports no secrets or forbidden patterns in the diff.

## Pros and Cons of the Options

### Option A: Replace `archjson` wholesale with FINOS CALM

* Good, because FINOS CALM is a pure open standard with a growing ecosystem.
* Bad, because it would discard the strict L0/L1/L2 separation (ADR-022), force a wholesale
  format migration of every existing `.archjson` file, and cram L1/L2, ArchiMate types,
  `evidence`, and `trustBoundary` into untyped `metadata` bags.

### Option B: Standards-aligned canonical L0 (keep `archjson`)

* Good, because it preserves the existing L0/L1/L2 separation and all existing fixtures.
* Good, because it aligns structurally with FINOS CALM `nodes`/`relationships` semantics while
  keeping a compact, product-controlled schema.
* Good, because thin deterministic adapters for FINOS CALM, Backstage, and ArchiMate can be
  added later without re-architecting the core.
* Bad, because the metadata fields add surface area to the canonical schema that must be
  documented and validated.

### Option C: External graph or vector database

* Good, because a dedicated graph DB offers rich query capabilities out of the box.
* Bad, because it introduces an external database dependency, breaks the Git-as-sole-source-of
  truth principle, and adds operational complexity for a feature set that a deterministic
  in-memory index covers.

## More Information

* OpenSpec change: `openspec/changes/lw-chg-034-architecture-knowledge-standards/`
* GitHub issue: #127
* Related ADRs: ADR-006 (single model format), ADR-019 (MCP canvas server), ADR-022
  (presentation layer separation)
* Reference standards:
  - FINOS CALM v1.3: https://github.com/finos/architecture-as-code
  - Open Knowledge Format v0.3: https://github.com/open-knowledge-format/open-knowledge-format
  - MADR v4.0.0: https://github.com/adr/madr
  - OpenTelemetry Resource Semantic Conventions v1.44.0:
    https://github.com/open-telemetry/semantic-conventions
  - Backstage Software Catalog Entity Descriptor:
    https://github.com/backstage/backstage
  - OpenLineage Specification:
    https://github.com/OpenLineage/OpenLineage/blob/main/spec/OpenLineage.json
  - OpenMetadata `entityLineage.json`:
    https://github.com/open-metadata/OpenMetadata/blob/main/openmetadata-spec/src/main/resources/json/schema/type/entityLineage.json
  - W3C PROV-O: https://www.w3.org/standards/history/prov-o/
