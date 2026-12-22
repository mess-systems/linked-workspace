# Proposal: lw-chg-034-architecture-knowledge-standards

## Why

Ground: maintainer feature request in issue #127. linked-workspace today is a diagramming
canvas with a Markdown wiki. It has no way to carry service-catalog metadata on model elements
(owner, lifecycle, trust boundary, external references, provenance evidence), no built-in
defence against secrets entering the canonical model, no read-only impact analysis over the
dependency graph, no standards-aligned architecture documentation linked to the graph, and no
read-only pipeline that ingests infrastructure or data-lineage artifacts into proposals.

Before / after: today a person draws diagrams and writes wiki pages, but cannot record who owns
a service, which trust boundary it sits in, what evidence supports a claim, or what happens
upstream/downstream when a node changes; an agent cannot ingest a docker-compose file, a
Kubernetes manifest, or a data-lineage document into a reviewable proposal, and cannot query
architecture documentation linked to graph nodes. After this change the workspace is a Git-native
architecture knowledge workspace: canonical L0 elements carry standards-aligned metadata, a
secret-scan gate protects every write path, `impact_analysis` and `doc_*` MCP tools expose
read-only knowledge, ADRs (MADR v4.0.0) and notes (OKF v0.3) live in `docs/` linked
bidirectionally to the graph, and a read-only ingestion pipeline turns infrastructure and
lineage artifacts into standard proposals with evidence.

Size: L (three pillars across schema, MCP server, workspace server, CLI, and docs; two-stage
workflow with Stage 1 proposal+ADR and Stage 2 implementation in waves).

This is a Stage 1 proposal only. It adds the ADR and the OpenSpec change artifacts
(`proposal.md`, `design.md`, `tasks.md`, delta specs). It touches no application code. Only the
maintainer approves or rejects it; Stage 2 implementation starts after approval and after
issue #125 (lw-chg-033) merges to `origin/main`.

## What Changes

This change adds only this proposal and the ADR. If approved, Stage 2 implements three pillars:

**Pillar 1 -- Service-catalog node metadata, secret-scan gate, and `impact_analysis`.**
Canonical L0 elements in `schemas/archjson/1.json` gain standards-aligned metadata fields:
`owner` (Backstage `spec.owner`), `lifecycle` (Backstage `spec.lifecycle`), `trustBoundary`
(security zone identifier), `resourceAttrs` (key-value map keyed by OpenTelemetry Resource
Semantic Conventions v1.44.0), `externalRefs` (array of `{ type, title, url }` shaped like
Backstage `metadata.links`), and `evidence[]` (flat W3C PROV-O-aligned JSON objects). The
existing `EvidenceItem` in `apps/workspace/src/workspace/proposals.ts` is unified with this
schema. A deterministic secret-scan gate (high-entropy tokens, private key headers, cloud/API
credential patterns, inline basic-auth URLs) is enforced inside `validate_operations`,
`canvas_act`, `canvas_import`, and proposal submission/acceptance. A read-only MCP tool
`impact_analysis` returns upstream/downstream dependency graphs with hop distance, crossed
`trustBoundary` transitions, affected `owner` values, and linked `docs/` entries.

**Pillar 2 -- `docs/` architecture knowledge layer linked to the graph.** ADRs are stored in
`docs/adr/` following MADR v4.0.0 with a compact YAML frontmatter reference block
`refs: { nodes: string[], views: string[] }`. Architecture notes are stored in `docs/notes/`
following Open Knowledge Format v0.3 with YAML frontmatter fields `status`, `stale_after`,
`sources`, `generated`, `verified`, and `x-lw-refs: { nodes: string[], views: string[] }`.
A deterministic reverse index (`nodeId -> docs[]`, `viewId -> docs[]`,
`docPath -> { nodes, views, status, stale }`) is built from YAML frontmatter refs AND inline
`[[el:id]]` wikilinks, rebuilding cleanly from Git files into memory / disposable `.lw-cache/`
(gitignored). This unifies with `apps/workspace/src/workspace/pages.ts` and
`apps/workspace/src/workspace/wikilinks.ts` so existing workspace pages and the new `docs/`
tree share one parser, path-safety guard, and deep-link resolver. Read-only MCP tools
(`doc_list`, `doc_get`, `doc_search`) expose the index; agent-authored doc mutations route
through the proposal review path with secret-scan enforced.

**Pillar 3 -- Read-only artifact ingestion pipeline -> `Proposal`.** A single read-only
adapter contract (`IngestAdapter`) normalizes infrastructure artifacts via OTel Resource
SemConv and data/lineage artifacts via OpenMetadata / OpenLineage, runs the Pillar 1
secret-scan gate, and emits standard `Proposal` payloads with `evidence[]` and
`externalRefs[]`. A shared ingestion runner matches candidates against an existing target L0
model using deterministic keys (stable ID + OTel `resourceAttrs`), computes a clean delta
(adds/updates/removals), and emits a proposal. Initial build and drift detection use the exact
same pipeline. Three reference adapters ship in Stage 2: Docker Compose (refactored from
`packages/arch-cli/src/commands/import-compose.ts` onto `IngestAdapter`), Kubernetes YAML
(Deployments, StatefulSets, Services, Ingresses, ConfigMap/Secret references -- names only,
never secret values), and OpenLineage/OpenMetadata JSON (data assets and lineage). A unified
CLI entrypoint `mess-arch ingest --adapter <compose|k8s|lineage> --input <path> [--model <id>]
--out <proposal.json>` is exposed.

**Architectural decisions (confirmed by the maintainer in issue #127, do not re-open):**

1. **Option B -- Standards-aligned canonical L0.** Keep `schemas/archjson/1.json` as a compact
   JSON Schema Draft 2020-12 canonical L0 format, structurally aligned with FINOS CALM v1.3,
   while preserving strict L0/L1/L2 separation (ADR-022). Full bidirectional exchange with
   FINOS CALM, Backstage `catalog-info.yaml`, and ArchiMate MEFF XML is deferred to thin
   deterministic adapters in a follow-up issue.
2. **Git as sole source of truth.** All canonical artifacts are plain text files in Git. Any
   index lives in memory or under a disposable, gitignored `.lw-cache/` that rebuilds
   deterministically.
3. **Staging-only writes with provenance.** No adapter or LLM may mutate canonical L0 directly.
   All automated discoveries enter through the existing `Proposal` flow with mandatory
   `evidence[]` and pass secret-scan before acceptance.
4. **Unify existing modules (no legacy duplicates).** Pillar 2 extends/unifies `pages.ts` and
   `wikilinks.ts`; Pillar 3 refactors `import-compose.ts` onto the new adapter contract.

Out of scope (explicitly deferred per the issue): Options/Alternatives branching entity & merge
UI; milestone/date/PR roadmap tracker inside `timeLayers`; complex Rego/CEL Policy-as-Code
architectural linter; thin export/import adapters for FINOS CALM v1.3, Backstage
`catalog-info.yaml`, and ArchiMate MEFF XML; external graph or vector database stack
(SurrealDB / Neo4j / Ollama) and any direct LLM extraction into canon without `evidence[]` and
human proposal review.

Depends on (must be on `main` before Stage 2 code starts): issue #125 (lw-chg-033) merged --
Pillar 1 modifies `schemas/archjson/1.json`, `apps/workspace/src/workspace/proposals.ts`, and
`apps/workspace/src/workspace/mcp.ts`, which overlap with lw-chg-033.

## Capabilities

### New Capabilities

- `service-catalog-metadata`: standards-aligned L0 element metadata fields (`owner`,
  `lifecycle`, `trustBoundary`, `resourceAttrs`, `externalRefs`, `evidence[]`) -- Pillar 1.
- `secret-scan-gate`: deterministic secret scanner enforced on all write paths -- Pillar 1.
- `impact-analysis`: read-only MCP tool for upstream/downstream dependency analysis -- Pillar 1.
- `docs-knowledge-layer`: MADR v4.0.0 ADRs and OKF v0.3 notes in `docs/` with bidirectional
  index linked to the graph -- Pillar 2.
- `ingestion-pipeline`: read-only `IngestAdapter` contract and shared runner emitting
  proposals -- Pillar 3.

### Modified Capabilities

- `mcp-canvas-server`: new read-only tools `impact_analysis`, `doc_list`, `doc_get`,
  `doc_search`; secret-scan gate on `validate_operations`, `canvas_act`, `canvas_import` --
  Pillars 1, 2.
- `proposal-review`: `EvidenceItem` unified with the canonical L0 `evidence[]` schema;
  secret-scan gate on proposal submission/acceptance -- Pillar 1.
- `import-proposal`: `import:compose` refactored onto the `IngestAdapter` contract -- Pillar 3.

Delta specs use `## ADDED Requirements` only (repo practice).

## Impact

See `design.md` and `tasks.md`. Key affected areas (Stage 2 only; this Stage 1 PR touches none
of them):

- `schemas/archjson/1.json`: new L0 element metadata fields (Pillar 1)
- `apps/workspace/src/workspace/proposals.ts`: `EvidenceItem` unification, secret-scan gate
  (Pillar 1)
- `apps/workspace/src/workspace/mcp.ts`: `impact_analysis`, `doc_list`/`doc_get`/`doc_search`
  tools, secret-scan enforcement (Pillars 1, 2)
- `apps/workspace/src/workspace/pages.ts`, `wikilinks.ts`: unified docs parser and reverse
  index (Pillar 2)
- `packages/arch-cli/src/commands/import-compose.ts`: refactored onto `IngestAdapter`
  (Pillar 3)
- `packages/arch-cli/src/cli.ts`: new `ingest` command (Pillar 3)
- New: `docs/adr/` MADR files, `docs/notes/` OKF files, `.lw-cache/` (gitignored)
- New: secret-scan module, ingestion adapter registry, three reference adapters

No Figma writes; no dependency changes expected (secret scanner and adapters are deterministic
TypeScript with no new runtime dependencies).

## Traceability

- Status: proposed
- Requirements: none (no existing LW-FR/LW-NFR covers service-catalog metadata, secret-scan
  gate, impact analysis, docs knowledge layer, or artifact ingestion; new requirement ids must
  come from the maintainer before Stage 2 implementation -- see design.md Open Questions)
- Design: none (no Figma frames exist for these backend/MCP surfaces)
- Milestone: none
- Issues: #127
- Approval: merging this pull request records the maintainer's approval of this proposal.
  Implementation (Stage 2) starts only after that, in fresh worktrees from `origin/main`, per
  the issue's two-stage workflow.

## Open Questions

1. Requirement ids: no LW-FR/LW-NFR entries exist for service-catalog metadata, secret-scan
   gate, impact analysis, docs knowledge layer, or artifact ingestion. Which new requirement
   ids does the maintainer add to mess-systems/requirements before Stage 2?
2. Secret-scan patterns: the exact deterministic pattern set (high-entropy thresholds,
   credential regexes) is a design decision recorded in design.md; does the maintainer want to
   review or amend the pattern list before implementation?
3. `.lw-cache/` location: the issue specifies a gitignored `.lw-cache/` directory; confirm the
   exact path relative to the workspace data directory.
4. Sequencing with lw-chg-033 (issue #125): Pillar 1 touches `schemas/archjson/1.json`,
   `proposals.ts`, and `mcp.ts` which lw-chg-033 also modifies. The issue mandates Stage 2
   starts only after #125 merges; confirm this sequencing holds.
5. CLI entrypoint: `mess-arch ingest` as a new command vs. extending `import:compose` -- the
   issue leaves the exact CLI shape to `design.md`; confirm the proposed shape.
