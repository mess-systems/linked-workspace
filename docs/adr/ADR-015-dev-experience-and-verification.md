# ADR-015. Dev experience and verification protocol

Status: Proposed · Scope: refactor `refactor/v1-clean`
Former ID: refactor series ADR-010 (`docs/refactor/adr/ADR-010-dev-experience-and-verification.md`), renumbered on 2026-12-05.

## Context

No `dev` script or watch mode (build before start, manual rebuild per client edit);
`demo.sh` runs `bun test` while the standard is vitest; `TOOLCHAIN.md`/`AGENTS.md`
repeat the wrong command; the screenshot script assumes a running server, suggests
chmod on fixtures and uses random debug ports; `demo.sh` writes fixed `/tmp` paths
and uses `pkill -f`; `.idea/` is untracked and trips `check-forbidden.sh`.

## Decision

1. **`bun dev`** (package.json `dev` script): esbuild watch for the client bundle +
   `bun --watch` for the server, one command, no external services, no auth.
   README quick start becomes `bun install && bun dev`.
2. **One test runner**: vitest everywhere (`bun run test`); `demo.sh`, AGENTS.md,
   TOOLCHAIN.md updated. `bun test` is not used by any script.
3. **Temp-dir discipline**: `demo.sh` and the screenshot script create temp
   workspace copies and temp `PERSISTENCE_DIR` (mktemp), clean up on exit, never
   chmod fixtures, never write fixed `/tmp` names; the screenshot script starts and
   stops its own server.
4. **Hygiene**: `.idea/` gitignored and excluded from `check-forbidden.sh`;
   `tools/poc/` deleted (contains a private-host reference the current patterns
   miss); the scan gains a generic saved-from/private-deployment pattern check
   without embedding any actual private host.
5. **Per-step verification** (plan.md): `bun run verify` (boundaries + build +
   test + render:fixture) and `demo.sh` green after every step;
   `scripts/check-forbidden.sh` + gitleaks before every commit; `bun.lock` host
   check after any dependency change (`BUN_CONFIG_REGISTRY=https://registry.npmjs.org`,
   empty `NPM_CONFIG_USERCONFIG`).
6. **Goldens and screenshots**: golden PNG refreshed when fixtures/render change;
   screenshots retaken in both themes at the UI step and the final step.

## Risks

- `bun --watch` restarts the server on any imported file change, dropping WS
  connections during dev; acceptable locally, clients reconnect.
- Watch mode adds a small script; no new dependencies (esbuild already present).

## Alternatives

- Vite dev server: new dependency and a second bundler; esbuild watch is enough;
  rejected.
- Makefile instead of package scripts: `bun dev` is the idiomatic entry; rejected.
