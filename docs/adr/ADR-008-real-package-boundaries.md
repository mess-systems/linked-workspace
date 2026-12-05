# ADR-008. Real package boundaries

Status: Proposed · Scope: refactor `refactor/v1-clean`
Former ID: refactor series ADR-003 (`docs/refactor/adr/ADR-003-real-package-boundaries.md`), renumbered on 2026-12-05.

## Context

Manifests declare `workspace:*` dependencies and `exports`, but code imports through
deep relative paths and 13 re-export shim files; the boundary checker only inspects
relative imports, so shims launder violations (assessment section 2.3). The declared
dependency graph is not the real one.

## Decision

1. All cross-package imports use package names (`@linked-workspace/arch-core`).
   Delete every shim (`packages/*/src/schema/*` re-exports, `editor/*` re-exports in
   collab/export) and every deep relative import from the client.
2. Each package keeps one public entry (`src/index.ts`); internal modules are not
   imported from outside. Public APIs are trimmed to what consumers actually use.
3. Rewrite `scripts/check-boundaries.ts`:
   - resolve **both** relative and package-name imports;
   - relative imports must stay inside the same package;
   - package-name imports must appear in the importer's `dependencies`;
   - the allowed graph matches target-architecture.md section 1 (no cycles);
   - library packages must not read `process.env` (composition roots and CLI excepted).
4. `tsconfig` paths remain for editor/tooling resolution; runtime resolution uses
   Bun workspaces + package `exports`.

## Risks

- Large mechanical diff (every import line in the client). Mitigated by doing it as
  one dedicated step with build+tests green before and after.
- Public-API trimming may break overlooked consumers; the compiler and boundary
  checker catch this at build time.

## Alternatives

- Keep shims and extend the checker to follow them: preserves indirection that
  exists only to dodge the checker; rejected.
- Publish packages to a registry: no external consumers; workspace protocol is
  simpler; rejected.
