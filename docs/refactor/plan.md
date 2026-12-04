# Refactor plan

Phase 2 executes these steps in order, **one commit per step**, on branch
`refactor/v1-clean`. The project must build and pass tests after every step.
Documents in this directory are the contract; deviations need a note here and, for
significant decisions, an ADR update.

## Verification protocol (every step)

Before committing a step:

1. `bun run verify` — boundaries + build + vitest + `render:fixture`.
2. `./demo.sh` — validate, render, short-lived server, tests.
3. `bash scripts/check-forbidden.sh` and `gitleaks dir --no-banner .`
   (plus `gitleaks git` on the committed range at the end).
4. If dependencies changed: install with
   `BUN_CONFIG_REGISTRY=https://registry.npmjs.org NPM_CONFIG_USERCONFIG= bun install`,
   then verify `bun.lock` hosts are only `registry.npmjs.org`.
5. Commit: author and committer `mess.systems <x@mess.systems>`, `git commit -s`,
   Conventional Commits message in English. Stage only the step's files.
6. No push, no PR, no merge unless explicitly instructed; push only this branch.

Baseline at plan time: build pass, 220 vitest tests pass (2 obsolete snapshots),
`check-forbidden` fails only on untracked `.idea/`.

## Steps

### Step 1 — Hygiene and one-command dev (`chore:`)

- `.gitignore`: add `.idea/`; `check-forbidden.sh`: exclude `.idea/`, add a generic
  `saved from url` / private-deployment pattern (no actual private hosts embedded).
- `demo.sh`: run `bun run test` (vitest), mktemp dirs for outputs and Yjs persistence,
  kill the server by PID (no `pkill -f`), cleanup trap.
- Add `dev` script: esbuild watch (client bundle) + `bun --watch` server; README quick
  start becomes `bun install && bun dev`.
- Fix `TOOLCHAIN.md` / `AGENTS.md` test commands to `bun run test`.

**Done when:** `bun dev` serves the UI with watch rebuild; `demo.sh` passes using only
temp dirs; forbidden scan passes on the tracked tree; no fixture chmod anywhere.
**Risk:** low; watch-mode WS reconnects are expected locally.

### Step 2 — Delete dead and prototype code (`refactor:`)

- Delete `tools/poc/` (contains a private-host reference in a saved-from comment).
- Delete the Lightpanda path: `lightpanda-failure.ts` + test, `render-diagram-html.ts`
  + test + snapshots, `docs/LIGHTPANDA.md`, `.cursor/rules` references.
- Delete deprecated surface: `ARCH_ELEMENT_TYPES` alias, `resolveKindFromElementType`,
  `detectArchJsonVersion`, `NODE_TYPES` legacy table (migrate any consumers),
  obsolete vitest snapshots.
- Agent prompt: remove the duplicate fixture reference and the `ideas/` pointer.

**Done when:** no references to the deleted modules remain; build + tests green;
forbidden scan green. **Risk:** low; compiler finds consumers.

### Step 3 — One model format (`refactor!:`)

- `arch-core`: drop the `version` field; delete `parseArchJson`, `parseArchJsonValue`,
  `stringifyArchJson`, `diagramSpecToArchProject`, the v1 error branch; remove legacy
  alias types from the catalog; update `metamodel/archimate-3.2.json` (sync test).
- Move the internal flat model to `arch-render` as `RenderView`/`RenderNode`/
  `RenderEdge` (type + resolver output only); update all consumers.
- Migrate fixtures to canonical types, preserving ids/names/descriptions:

  | Alias | Canonical type |
  |---|---|
  | `SERVICE` | `APPLICATION_SERVICE` |
  | `DATABASE` | `SYSTEM_SOFTWARE` |
  | `QUEUE` | `SYSTEM_SOFTWARE` |
  | `GATEWAY` | `APPLICATION_COMPONENT` |
  | `CACHE` | `SYSTEM_SOFTWARE` |
  | `CLIENT` | `APPLICATION_COMPONENT` |
  | `EXTERNAL` | `APPLICATION_COMPONENT` |

  (Per-fixture adjustments allowed where the element is clearly a device/node;
  record them in the commit message.)
- Rewrite schema/composition tests for the new contract; refresh golden PNG and
  markdown snapshots.
- Rewrite `docs/ARCH-DIAGRAM-MODEL-FOR-AI.md`, `docs/ARCHJSON-LLM-PLAYBOOK.md`, the
  agent system prompt and `archjson_schema_hints` rules: no version field, no
  aliases, no v1/v2 vocabulary.

**Done when:** `grep -ri 'diagramspec\|legacy\|\bv1\b\|\bv2\b'` over `packages/`,
`apps/`, `scripts/`, `tools/fixtures/` and product docs returns nothing (refactor
docs in `docs/refactor/` are the historical record and are exempt); build + tests +
demo green. **Risk:** largest diff; golden images change — review them visually.

### Step 4 — One Yjs wire + collab modules (`refactor:`)

- Delete flat `nodes`/`edges` maps, `upgradeWireToV2`, `hasLegacyFlatContent`,
  duplicate write paths; single wire shape; no version marker in `meta`.
- Split `y-arch-sync.ts` into `doc-shape`, `project-binding`, `view-ops`,
  `time-layer-ops`, `composite-ops`, `session-state`.
- Add baseline-edit operations (element/relation delete on Base removes records and
  dependent view rows across views); keep slice delta semantics unchanged.
- Rewrite collab tests: drop legacy-migration cases, add wire-shape and baseline-edit
  cases. Document that old LevelDB dirs are disposable.

**Done when:** collab tests green; no flat-wire code remains; modules ≤ ~600 lines.
**Risk:** medium — the wire is the product's heart; round-trip tests are the guard.

### Step 5 — Real package boundaries (`refactor:`)

- Delete all re-export shims; convert every cross-package import (including the
  client's deep relative imports) to package names; trim public APIs.
- Rewrite `check-boundaries.ts`: relative imports stay in-package; package imports
  must be declared dependencies; allowed graph per target-architecture section 1; no
  `process.env` in library packages.

**Done when:** checker green; zero cross-package relative imports; build + tests
green. **Risk:** mechanical but broad; compiler + checker catch misses.

### Step 6 — Access seams + 12-factor config (`feat:`)

- New `arch-access` package: `Principal`, `AuthProvider` (no-auth default,
  proxy-headers, OIDC/JWKS via `node:crypto`), `PolicyEngine` (allow-all default,
  OPA with batched redaction, timeout/cache/fail-closed).
- Server config module: zod env schema, single names (`PORT`, `DATA_DIR`, `AGENT_*`,
  `AUTH_MODE`, `POLICY_MODE`, `OPA_*`, …), fail-fast; `.env.example` complete;
  CORS same-origin by default.
- Guard **all** REST routes with auth + policy (closes the models/pages hole);
  move auth/OPA out of `arch-collab`; update root compose env.
- Tests: adapters (generated RSA keys, stub OPA HTTP server), route guards.

**Done when:** dev mode unchanged (no-auth/allow-all); REST writes enforce policy in
OPA mode (test-proven); no env reads in libraries; build + tests green.
**Risk:** medium — auth changes; default mode keeps dev frictionless.

### Step 7 — Agent configuration seam (`refactor:`)

- `arch-agent` takes options only; delete `process.env` reads, the hardcoded
  `127.0.0.1:1234` default and `lm-studio` fallback key; server/CLI build options
  from `AGENT_*`; agent off when unset; identity headers passed when configured.

**Done when:** no env reads or provider defaults in `arch-agent`; agent tests green;
manual check: agent off without config, on with a configured endpoint.
**Risk:** low.

### Step 8 — Server modules + integration tests (`refactor:`)

- Split `main.ts` into `server/{index,config,http/routes,http/static,ws/sync,
  ws/readonly,persistence}.ts`; injected services; route table.
- Integration tests on ephemeral ports with temp dirs: models/pages CRUD + guards,
  WS read-write/read-only, health, static, hydrate/autosave.

**Done when:** composition root ≤ ~150 lines; integration tests green; demo green.
**Risk:** medium — WS interop (single yjs copy) must be preserved exactly.

### Step 9 — Client modules, behaviour-preserving (`refactor:`)

- Split `collab-app.ts` into editor/panels/ui modules per target-architecture section 5.2;
  explicit editor-state object; one-way data flow; `api.ts` typed client.
- Unit-test pure logic (keymap prep, menu models, clipboard, id generation).

**Done when:** no client file > ~600 lines; UI behaviour unchanged (manual smoke);
build + tests green. **Risk:** medium — extraction order: state first, then behaviours.

### Step 10 — UI redesign (`feat:`)

- Implement ui-redesign.md: top bar, sidebar, single grouped toolbar, right dock,
  status bar; component system; dimension tokens; palettes/swatches from tokens;
  generated `brand-tokens.ts` for headless export (sync script + CI check);
  shortcut registry + `?` help; modals/toasts replace native dialogs; export menu;
  duplicates removed (LIBRARY ×1, AGENT ×1, no FAB, no room input); editable Base
  gating; explicit Markdown export modes.
- Rewrite `app.css` token-only; remove inline styles and legacy CSS aliases; shrink
  the colour-policy allowlist; add size-token policy check.
- Retake screenshots in both themes (welcome, canvas, library, agent, shortcuts).

**Done when:** every inventory action exists exactly once; states/shortcuts per
ui-redesign.md; screenshots refreshed; build + tests + demo green.
**Risk:** highest visual change — screenshot review in both themes is the guard.

### Step 11 — Deployment shape (`feat:`)

- Dockerfile: non-root user, pinned Bun, volumes, healthcheck; root compose stays
  single-service with the new env names.
- Delete `docker-compose.gateway.yml`, `infra/apisix/`, `scripts/stack-up.ts`.
- Add `docs/deployment.md`, `deploy/compose.example.yml`, `deploy/opa/` (Rego +
  data + tests moved and updated for batched redaction).

**Done when:** `docker build` succeeds (or the blocker is reported); example compose
passes `docker compose config`; deployment doc covers Keycloak/APISIX/agentgateway/
OPA wiring. **Risk:** low; example compose is explicitly not CI-tested.

### Step 12 — Docs rewrite + final verification (`docs:`)

- Rewrite README (quick start `bun dev`, current architecture), AGENTS.md,
  TOOLCHAIN.md, branding.md (dimension tokens, generated module), ROADMAP.md,
  `.cursor/rules/*`; fold DOCKER/POLICY into deployment.md; ensure zero v1/v2/legacy
  vocabulary in product docs.
- Final pass: `bun run verify`, `./demo.sh`, `check-forbidden.sh`, gitleaks
  (`dir` + `git`), `bun.lock` host check, screenshots current in both themes.
- Produce the Phase 2 report: commit list, per-step outcomes, deferred items,
  check results, screenshot paths.

**Done when:** all checks green; docs match the shipped state. **Risk:** low.

## Deliberately deferred (not in this refactor)

- Live Keycloak/APISIX/agentgateway/OPA deployment and a maintained full compose
  (seams + example only, per requirement 3b).
- MCP server endpoint (configuration pattern reserved).
- In-page live diagram embedding and wiki search (ROADMAP items).
- DOM-level client test environment (needs a dependency justification).
- Export theme option (PNG/SVG stay light by default).

## Ordering rationale and rollback

Model first (steps 3–4) because everything consumes it; boundaries (5) before new
packages (6–7) so the new code lands on enforced rules; server/client splits (8–9)
before the UI redesign (10) so it lands on clean modules; deployment and docs last
(11–12) when the surface is stable. Each step is one commit: a bad step is reverted
with `git revert <step>` without touching later work.
