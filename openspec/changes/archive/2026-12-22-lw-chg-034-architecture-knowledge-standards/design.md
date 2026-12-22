# Design: lw-chg-034-architecture-knowledge-standards

## Context

This design covers Stage 2 implementation of issue #127 (maintainer feature request of
2026-12-22), structured as three pillars across two waves. Stage 1 (this PR) adds only the ADR
(ADR-023) and the OpenSpec change artifacts; no application code changes.

Analysed at `origin/main` commit `ba1d0ce` (merge of PR #126, lw-chg-033 proposal). File and
line references are from that commit. The issue's architectural decisions (Option B, Git as
sole source of truth, staging-only writes, unify existing modules) are confirmed by the
maintainer and are not re-opened here.

## Goals / Non-Goals

**Goals:**

- Pillar 1: canonical L0 elements carry standards-aligned service-catalog metadata; a
  deterministic secret-scan gate protects every write path; a read-only `impact_analysis` MCP
  tool exposes the dependency graph.
- Pillar 2: ADRs (MADR v4.0.0) and notes (OKF v0.3) live in `docs/` linked bidirectionally to
  L0 nodes and views; a disposable reverse index serves read-only MCP doc tools.
- Pillar 3: a read-only `IngestAdapter` contract and shared runner turn infrastructure and
  lineage artifacts into standard proposals with evidence; three reference adapters (compose,
  k8s, lineage) ship.

**Non-Goals:**

- Replacing `archjson` with FINOS CALM (Option A, rejected in ADR-023).
- An external graph or vector database (Option C, rejected in ADR-023).
- Full bidirectional exchange with FINOS CALM v1.3, Backstage `catalog-info.yaml`, ArchiMate
  MEFF XML (deferred to a follow-up issue).
- Options/Alternatives branching entity & merge UI; milestone/date/PR roadmap tracker inside
  `timeLayers`; complex Rego/CEL Policy-as-Code linter.
- Any direct LLM extraction into canon without `evidence[]` and human proposal review.
- Figma writes of any kind; dependency changes (none needed).

## Decisions

### A. Pillar 1 -- Service-catalog metadata, secret-scan gate, impact_analysis

**Decision A1 (L0 metadata fields).** `schemas/archjson/1.json` `$defs.element` gains six
optional fields, all backward-compatible with existing fixtures:

- `owner`: `{ "type": "string" }` -- modeled on Backstage `spec.owner`.
- `lifecycle`: `{ "type": "string", "enum": ["experimental", "production", "deprecated"] }` --
  modeled on Backstage `spec.lifecycle`.
- `trustBoundary`: `{ "type": "string" }` -- security zone / trust boundary identifier.
- `resourceAttrs`: `{ "type": "object", "additionalProperties": { "type": "string" } }` --
  key-value map keyed by OTel Resource SemConv v1.44.0 (`service.*`, `k8s.*`, `container.*`,
  `cloud.*`, `vcs.*`).
- `externalRefs`: array of `{ "type": "string", "title": "string", "url": "string" }` where
  `type` enum covers `repo | terraform | helm | ansible | docker | openmetadata | runbook |
  dashboard | issue | pr`.
- `evidence`: array of `{ source, artifact, observedAt, generatedBy?, verifiedBy?,
  verifiedAt?, note?, confidence? }` -- flat W3C PROV-O-aligned JSON objects (no RDF/JSON-LD).

**Decision A2 (EvidenceItem unification).** The existing `EvidenceItem` type in
`apps/workspace/src/workspace/proposals.ts` (currently `{ kind, ref, observedAt?, note? }`)
is extended to match the canonical `evidence[]` schema: `{ source, artifact, observedAt,
generatedBy?, verifiedBy?, verifiedAt?, note?, confidence? }`. The old `kind`/`ref` fields are
mapped: `kind` -> `source`, `ref` -> `artifact`. Accepting a proposal preserves `evidence[]`,
`externalRefs[]`, and `resourceAttrs` on the target element.

**Decision A3 (secret-scan gate).** A new module
`apps/workspace/src/workspace/secret-scan.ts` exports a deterministic `scanForSecrets(payload:
unknown): SecretFinding[]` function. Patterns: private key headers (`-----BEGIN ... PRIVATE
KEY-----`), high-entropy tokens (Shannon entropy > threshold on long alphanumeric strings),
cloud/API credential patterns (AWS `AKIA...`, GitHub `ghp_...`, generic `api_key`/`token`/
`password` assignments), inline basic-auth URLs (`://user:pass@`). The gate is enforced inside
`validate_operations`, `canvas_act`, `canvas_import`, and proposal submission/acceptance before
any payload is written to canon or stored as a valid proposal. Findings return structured
errors naming the field path (e.g. `operations[0].set.password`) without echoing the secret
value.

**Decision A4 (impact_analysis MCP tool).** New read-only MCP tool in
`apps/workspace/src/workspace/mcp.ts`:
- Input: `{ modelId, elementId, direction?: "upstream" | "downstream" | "both", maxDepth?:
  number }`.
- Output: impacted L0 elements and relations (with hop distance), crossed `trustBoundary`
  transitions, affected `owner` values, and linked `docs/` entries (populated when Pillar 2 is
  present, empty array otherwise).
- Strictly read-only: no mutations, no proposal creation. Boundary script
  (`scripts/check-boundaries.ts`) fails if the tool's code path imports model-write modules.

### B. Pillar 2 -- docs/ architecture knowledge layer

**Decision B1 (document conventions).** Two document types under `docs/`:
- `docs/adr/*.md`: MADR v4.0.0 with compact YAML frontmatter `refs: { nodes: string[], views:
  string[] }`.
- `docs/notes/*.md`: OKF v0.3 with YAML frontmatter `status`, `stale_after`, `sources`,
  `generated`, `verified`, and `x-lw-refs: { nodes: string[], views: string[] }`.

**Decision B2 (bidirectional index).** A new module
`apps/workspace/src/workspace/docs-index.ts` parses YAML frontmatter refs AND inline
`[[el:id]]` wikilinks (reusing `parseWikiTokens` from `wikilinks.ts`) to build a deterministic
reverse index: `nodeId -> docs[]`, `viewId -> docs[]`, `docPath -> { nodes, views, status,
stale }`. The index rebuilds from Git files on startup or file change into memory; an optional
disposable cache under `.lw-cache/` (gitignored) persists across restarts and rebuilds
deterministically when deleted.

**Decision B3 (unify with pages.ts / wikilinks.ts).** `pages.ts` and `wikilinks.ts` are
extended so that workspace pages and the new `docs/adr/` + `docs/notes/` tree share one parser,
one path-safety guard (`safeJoinUnder`), and one deep-link resolver. Existing `[[el:id]]`
deep-links are preserved. No parallel deprecated copies remain.

**Decision B4 (MCP doc tools).** New read-only MCP tools in `mcp.ts`: `doc_list`, `doc_get`,
`doc_search` with optional filtering by `nodeId`, `viewId`, `kind` (`adr | note`), and
`status`. Agent-authored doc additions/updates route through the existing proposal review path
with secret-scan enforced; direct unreviewed writes to `docs/` over MCP are rejected.

### C. Pillar 3 -- Read-only artifact ingestion pipeline

**Decision C1 (IngestAdapter contract).** A new module
`packages/arch-cli/src/ingest/adapter.ts` defines:
```typescript
interface IngestAdapter {
  readonly name: string;
  read(inputPath: string): Promise<IngestResult>;
}
interface IngestResult {
  elements: CandidateElement[];
  relations: CandidateRelation[];
}
interface CandidateElement {
  stableId: string;
  type: string;
  name: string;
  resourceAttrs: Record<string, string>;
  externalRefs: ExternalRef[];
  evidence: EvidenceItem[];
}
```
Adapters read local artifact files strictly read-only and return normalized candidates. The
adapter registry (`packages/arch-cli/src/ingest/registry.ts`) maps adapter names to
implementations so Terraform, Ansible, and log adapters plug in later with zero core changes.

**Decision C2 (shared ingestion runner).** `packages/arch-cli/src/ingest/runner.ts` matches
candidates against an existing target L0 model (if provided) using deterministic keys (stable
ID + OTel `resourceAttrs` such as `service.name`, `k8s.deployment.name`,
`container.image.name`, or data asset FQN), computes a clean delta (adds/updates/removals), runs
the Pillar 1 secret-scan gate, and emits a standard `Proposal` JSON payload. Running against an
empty/new model creates an initial architecture proposal; re-running against an existing model
produces a drift proposal with `evidence[]` pointing to the source artifact path/line.

**Decision C3 (three reference adapters).**
- **Compose adapter** (`packages/arch-cli/src/ingest/adapters/compose.ts`): refactors the
  parsing logic from `packages/arch-cli/src/commands/import-compose.ts` onto `IngestAdapter`.
  Emits `container.*` / `service.*` `resourceAttrs`, `docker` `externalRefs`, and `evidence[]`.
  The old `import:compose` command becomes a thin alias over the new pipeline; no duplicated
  compose parser remains.
- **Kubernetes adapter** (`packages/arch-cli/src/ingest/adapters/k8s.ts`): parses Deployments,
  StatefulSets, Services, Ingresses, and ConfigMap/Secret *references* (names only, never
  secret values) into L0 nodes/relations with `k8s.*` `resourceAttrs` and `evidence[]`.
- **Lineage adapter** (`packages/arch-cli/src/ingest/adapters/lineage.ts`): maps data assets
  (`Table` / `Topic` / `Dataset` -> `data-object`) and lineage (`Job` inputs/outputs -> `reads`
  / `writes` relations) following OpenLineage and OpenMetadata schemas, with `openmetadata`
  `externalRefs` and `evidence[]`.

**Decision C4 (CLI entrypoint).** New command `mess-arch ingest --adapter <compose|k8s|lineage>
--input <path> [--model <id>] --out <proposal.json>` in
`packages/arch-cli/src/cli.ts`. The existing `import:compose` is kept as a thin alias that
delegates to the same pipeline.

### D. Sequencing and waves

Stage 2 implements in two waves from fresh `origin/main` worktrees, after issue #125
(lw-chg-033) merges:

- **Wave A (parallelizable across two separate worktrees):**
  - Pillar 1 (L0 metadata, secret-scan gate, `impact_analysis`)
  - Pillar 2 (`docs/` MADR v4.0.0 + OKF v0.3 + reverse index + MCP doc tools)
- **Wave B (after Pillar 1 lands on `main`):** Pillar 3 (ingestion contract + reference
  adapters), because the runner depends on the Pillar 1 secret-scan gate and `EvidenceItem`
  unification.

## Figma

None. This change covers backend schema, MCP server tools, CLI, and docs conventions. No Figma
frames exist for these surfaces and no Figma writes are needed.

## Requirements

None exist today. No LW-FR/LW-NFR entry in mess-systems/requirements covers service-catalog
metadata, secret-scan gate, impact analysis, docs knowledge layer, or artifact ingestion. New
requirement ids must come from the maintainer before Stage 2 implementation (Open Question 1).
The delta specs under `specs/` state the behaviour this change delivers; the maintainer may want
matching entries in the requirements repository.

Related existing requirements (exercised, not modified): LW-FR-AGT-002 (agent changes are
proposals), LW-FR-AGT-012 (canvas_act), LW-FR-AGT-013 (proposal provenance), LW-FR-REV-005 to
LW-FR-REV-007 (proposal review path), LW-FR-MDL-008 (element properties), LW-FR-WIK-001/
LW-FR-WIK-002 (wiki pages and links), LW-FR-DAT-006 (external-key precedent).

## Coordination

- **lw-chg-033-ui-proposal-preview-mcp-fixes** (issue #125, proposal merged, implementation
  pending): modifies `schemas/archjson/1.json` (no format change expected per its design),
  `apps/workspace/src/workspace/proposals.ts` (stale short-circuit), and
  `apps/workspace/src/workspace/mcp.ts` (handshake, resources, operation schemas). Pillar 1 of
  this change modifies the same three files. The issue mandates Stage 2 starts only after #125
  merges to `origin/main`; whichever lands first, the other rebases.
- **lw-chg-029-mcp-app-demo** (proposed): extends the MCP `capabilities` declaration in
  `mcp.ts`. This change adds new tools to the same server; complementary but edits the same
  file.
- **lw-chg-030-agent-panel-mcp-demo** (proposed): consumes `canvas_snapshot` / `canvas_act` /
  `proposal_list` as a client; the secret-scan gate adds validation errors to those tools'
  responses.

## Open Questions

1. Requirement ids for the new capabilities (service-catalog metadata, secret-scan gate,
   impact analysis, docs knowledge layer, ingestion pipeline) do not exist in
   mess-systems/requirements. Which new LW-FR/LW-NFR ids does the maintainer add before Stage
   2?
2. Secret-scan pattern set: the exact entropy threshold and credential regexes are proposed in
   Decision A3. Does the maintainer want to review or amend the pattern list before
   implementation?
3. `.lw-cache/` location: proposed as `<dataDir>/.lw-cache/` (gitignored). Confirm the exact
   path relative to the workspace data directory.
4. Sequencing with lw-chg-033: the issue mandates Stage 2 starts only after #125 merges.
   Confirm this sequencing holds, or whether Wave A Pillar 2 (which touches fewer shared files)
   can start earlier.
5. CLI entrypoint shape: `mess-arch ingest` as a new top-level command (Decision C4) vs.
   extending the existing `import:compose` subcommand. Confirm the proposed shape.
6. OKF v0.3 frontmatter fields: the issue lists `status`, `stale_after`, `sources`,
   `generated`, `verified`, `x-lw-refs`. Confirm this field set matches the maintainer's
   expectation of OKF v0.3, or whether additional OKF fields should be supported.
