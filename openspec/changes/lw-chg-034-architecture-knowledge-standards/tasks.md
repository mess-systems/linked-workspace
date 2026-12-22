# Tasks: lw-chg-034-architecture-knowledge-standards

Stage 1 (this PR): ADR-023 + OpenSpec change artifacts only. No application code.
Stage 2 starts only after the maintainer approves this proposal (merge of the proposal PR)
AND issue #125 (lw-chg-033) merges to `origin/main`. Implementation happens in fresh worktrees
from `origin/main`, per the issue's two-stage workflow. Every commit carries DCO sign-off
(`git commit -s`).

Order: Wave A (Pillar 1 and Pillar 2 in parallel across two worktrees), then Wave B (Pillar 3
after Pillar 1 lands on `main`). Every scenario has a unit test whose title carries
`[lw-chg-034-architecture-knowledge-standards/AC-n]`.

## Stage 1 -- Proposal + ADR (this PR)

- [x] 1.1 Author `docs/adr/ADR-023-architecture-knowledge-and-standards.md` (MADR 4.0 format).
- [x] 1.2 Author `openspec/changes/lw-chg-034-architecture-knowledge-standards/` (`proposal.md`,
  `design.md`, `tasks.md`, delta specs under `specs/`).
- [x] 1.3 Update `docs/adr/README.md` with the ADR-023 entry.
- [ ] 1.4 Run `npx @fission-ai/openspec@2.3.0 validate lw-chg-034-architecture-knowledge-standards --strict`.
- [ ] 1.5 Run `bun run plan:next` and commit the regenerated `docs/plan/NEXT.md`.
- [ ] 1.6 Run `scripts/check-forbidden.sh` -- clean.
- [ ] 1.7 PR references `Part of #127` (not `Closes #127`).

## Wave A -- Pillar 1: Service-catalog metadata, secret-scan gate, impact_analysis

Starts after: proposal approved AND lw-chg-033 merged to `origin/main`.

- [ ] 1.1 Schema: add `owner`, `lifecycle`, `trustBoundary`, `resourceAttrs`, `externalRefs`,
  `evidence` to `$defs.element` in `schemas/archjson/1.json`. Backward-compatible: all existing
  `.archjson` fixtures and templates still validate. Unit test: `[lw-chg-034/AC-1]`.
- [ ] 1.2 EvidenceItem unification: extend `EvidenceItem` in
  `apps/workspace/src/workspace/proposals.ts` to `{ source, artifact, observedAt, generatedBy?,
  verifiedBy?, verifiedAt?, note?, confidence? }`; map old `kind`->`source`, `ref`->`artifact`.
  Accepting a proposal preserves `evidence[]`, `externalRefs[]`, `resourceAttrs` on the target
  element. Unit test: `[lw-chg-034/AC-2]`.
- [ ] 1.3 Secret-scan module: create `apps/workspace/src/workspace/secret-scan.ts` with
  deterministic `scanForSecrets(payload)` -- private key headers, high-entropy tokens, cloud/API
  credential patterns, inline basic-auth URLs. Returns structured findings with field paths,
  no secret values echoed. Unit tests: `[lw-chg-034/AC-3]`.
- [ ] 1.4 Wire secret-scan gate into `validate_operations`, `canvas_act`, `canvas_import`, and
  proposal submission/acceptance in `apps/workspace/src/workspace/mcp.ts` and
  `proposals.ts`. Unit tests: `[lw-chg-034/AC-3]`.
- [ ] 1.5 MCP `impact_analysis` tool in `mcp.ts`: input `{ modelId, elementId, direction?,
  maxDepth? }`; output impacted elements/relations with hop distance, crossed `trustBoundary`
  transitions, affected `owner` values, linked `docs/` entries (empty until Pillar 2). Read-only;
  boundary script check. Unit tests: `[lw-chg-034/AC-4]`.
- [ ] 1.6 `bun run verify`, `bun run check:all`, `scripts/check-forbidden.sh` pass.

## Wave A -- Pillar 2: docs/ architecture knowledge layer

Starts after: proposal approved. Parallelizable with Pillar 1 in a separate worktree.

- [ ] 2.1 Docs parser: extend `apps/workspace/src/workspace/pages.ts` and `wikilinks.ts` to
  parse `docs/adr/*.md` (MADR v4.0.0 + `refs` frontmatter) and `docs/notes/*.md` (OKF v0.3 +
  `x-lw-refs` frontmatter). Shared parser, path-safety guard (`safeJoinUnder`), deep-link
  resolver. Unit tests: `[lw-chg-034/AC-5]`.
- [ ] 2.2 Reverse index: create `apps/workspace/src/workspace/docs-index.ts` building
  `nodeId -> docs[]`, `viewId -> docs[]`, `docPath -> { nodes, views, status, stale }` from
  frontmatter refs AND inline `[[el:id]]` tokens. Rebuilds deterministically from Git files;
  optional `.lw-cache/` (gitignored) persists across restarts. Unit tests: `[lw-chg-034/AC-6]`.
- [ ] 2.3 MCP doc tools: `doc_list`, `doc_get`, `doc_search` in `mcp.ts` with filtering by
  `nodeId`, `viewId`, `kind` (`adr | note`), `status`. Read-only. Unit tests:
  `[lw-chg-034/AC-7]`.
- [ ] 2.4 Proposal-gated doc updates: agent-authored doc additions/updates route through the
  proposal review path with secret-scan enforced; direct unreviewed writes to `docs/` over MCP
  are rejected. Unit tests: `[lw-chg-034/AC-8]`.
- [ ] 2.5 `impact_analysis` includes linked docs for impacted nodes (depends on Pillar 1
  landing). Unit tests: `[lw-chg-034/AC-7]`.
- [ ] 2.6 `bun run verify`, `bun run check:all`, `scripts/check-forbidden.sh` pass.

## Wave B -- Pillar 3: Read-only artifact ingestion pipeline

Starts after: Pillar 1 lands on `main` (runner depends on secret-scan gate and EvidenceItem
unification).

- [ ] 3.1 `IngestAdapter` contract: create `packages/arch-cli/src/ingest/adapter.ts` with the
  `IngestAdapter` interface, `IngestResult`, `CandidateElement`, `CandidateRelation` types.
  Unit tests: `[lw-chg-034/AC-9]`.
- [ ] 3.2 Adapter registry: create `packages/arch-cli/src/ingest/registry.ts` mapping adapter
  names to implementations. Unit tests: `[lw-chg-034/AC-9]`.
- [ ] 3.3 Shared ingestion runner: create `packages/arch-cli/src/ingest/runner.ts` -- matches
  candidates against an existing L0 model via deterministic keys (stable ID + `resourceAttrs`),
  computes delta, runs secret-scan gate, emits `Proposal` payload. Unit tests:
  `[lw-chg-034/AC-9, AC-10]`.
- [ ] 3.4 Compose adapter: refactor `packages/arch-cli/src/commands/import-compose.ts` parsing
  onto `IngestAdapter` in `packages/arch-cli/src/ingest/adapters/compose.ts`. Emits
  `container.*`/`service.*` `resourceAttrs`, `docker` `externalRefs`, `evidence[]`. No
  duplicated parser remains. Fixture tests: `[lw-chg-034/AC-11, AC-13]`.
- [ ] 3.5 Kubernetes adapter: `packages/arch-cli/src/ingest/adapters/k8s.ts` -- parses
  Deployments, StatefulSets, Services, Ingresses, ConfigMap/Secret references (names only,
  never secret values). Emits `k8s.*` `resourceAttrs`, `evidence[]`. Fixture tests:
  `[lw-chg-034/AC-11, AC-12]`.
- [ ] 3.6 Lineage adapter: `packages/arch-cli/src/ingest/adapters/lineage.ts` -- maps OpenLineage
  / OpenMetadata data assets and lineage to L0 nodes/relations. Emits `openmetadata`
  `externalRefs`, `evidence[]`. Fixture tests: `[lw-chg-034/AC-11]`.
- [ ] 3.7 CLI entrypoint: `mess-arch ingest --adapter <compose|k8s|lineage> --input <path>
  [--model <id>] --out <proposal.json>` in `packages/arch-cli/src/cli.ts`. `import:compose`
  becomes a thin alias. Unit tests: `[lw-chg-034/AC-9]`.
- [ ] 3.8 Secret redaction: secret values inside Kubernetes `Secret` manifests or Compose
  `environment` blocks are never copied into `resourceAttrs`, `properties`, `evidence`, or
  proposal output. Unit tests: `[lw-chg-034/AC-12]`.
- [ ] 3.9 `bun run verify`, `bun run check:all`, `scripts/check-forbidden.sh` pass.

## Close-out (final Stage 2 PR)

- [ ] C.1 Every scenario AC-1..AC-14 has a test whose title carries
  `[lw-chg-034-architecture-knowledge-standards/AC-n]`.
- [ ] C.2 `bun run verify`, `bun run check:all` pass; `scripts/check-forbidden.sh` clean.
- [ ] C.3 Mark the change done, archive with
  `npx @fission-ai/openspec@2.3.0 archive lw-chg-034-architecture-knowledge-standards --yes`
  (run from outside the repo root or a global install), regenerate `docs/plan/NEXT.md` with
  `bun run plan:next`, commit together.
- [ ] C.4 The final PR names `Closes #127`.
