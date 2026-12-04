# Assessment — current state of linked-workspace

Scope: full tree at `origin/main` (`d4d53ed`), branch `refactor/v1-clean`.
Method: read every package manifest, the server, the client, the schemas, the collab
binding, the render/export/import/agent/CLI code, all scripts, CI, Docker/compose,
policy and infra files, all docs and `.cursor/rules`; ran the baseline checks.

Baseline verification (before any change):

| Check | Result |
|---|---|
| `bun run build` (tsc + 2 esbuild bundles) | pass |
| `bun run test` (vitest) | 34 files, 220 tests pass; **2 obsolete snapshots** |
| `bun test` (Bun runner, used by `demo.sh`) | 220 pass (Bun's vitest compat layer) |
| `scripts/check-forbidden.sh` | fails on **untracked** `.idea/workspace.xml` (home path); tracked tree is clean |
| gitleaks | available locally (v8.x on PATH); CI runs `dir` + `git` scans |

Size: 258 tracked files, ~25.5k lines of TS/JS/HTML/CSS. Seven `arch-*` packages plus
`apps/workspace`. Three files hold 40% of the code: `collab-app.ts` (5204),
`y-arch-sync.ts` (2533), `main.ts` (883).

---

## 1. What is good and must survive

1. **One process, files as the source of truth.** `apps/workspace` serves UI, wiki,
   models and Yjs sync; models autosave to `.archjson` (debounced, `hydrate.ts`).
   Simple to run, simple to back up, git-friendly. Keep.
2. **A real semantic model.** `archProjectSchema`
   (`packages/arch-core/src/schema/arch-project.ts`) separates elements/relations from
   views, validates referential integrity, composite membership, cycles, time-layer
   deltas. This is the product's core value. Keep (cleaned of legacy).
3. **One draw pipeline everywhere.** `packages/arch-render/src/editor/*` renders the
   live canvas, headless PNG (`@napi-rs/canvas`), SVG (`svgcanvas`) and export layout
   from the same code. Keep.
4. **Collab with a read-only projection.** The server builds a redacted projection doc
   for read-only sessions (`main.ts setupReadonlyWSConnection`) instead of trusting the
   client. Good design; keep, but move policy enforcement to a seam.
5. **Proposal-only agent.** `DiagramAgentService` queues runs, streams SSE, returns a
   proposal a human applies. Tools are sandboxed to a working directory. Keep.
6. **Brand system.** `brand-tokens.css` is a pinned copy of `mess-systems/brand`
   (sync script + CI drift check), `brand-layers.css` derives product semantics from
   `--ms-*` primitives, light/dark/system themes work, canvas reads CSS variables.
   Keep and extend to sizes.
7. **Hygiene tooling.** `check-forbidden.sh`, gitleaks in CI, boundary checker, DCO,
   SPDX headers, fictional fixtures only. Keep and strengthen.
8. **Tests exist and are fast** (220 tests, <1 s): schema validation, time-layer
   composition, collab round-trips, edge geometry, golden PNG with tolerance, markdown
   snapshots. Keep the approach; rewrite around the new model.

## 2. What blocks evolution

### 2.1 Legacy dual format everywhere (requirement 1)

The on-disk format is already v2-only (`load.ts` throws on version 1), but the legacy
flat format is still alive as a *second model* throughout the code:

- `packages/arch-core/src/schema/diagram-spec.ts` — `DiagramSpec`, `parseArchJson`,
  `parseArchJsonValue`, `stringifyArchJson`, `diagramSpecToArchProject` (flat→v2
  converter). Exported from the package index.
- `packages/arch-core/src/schema/load.ts` — v1 error branch, `detectArchJsonVersion`.
- `packages/arch-collab/src/y-arch-sync.ts` — dual Yjs wire: flat `nodes`/`edges` maps
  plus v2 `elements`/`relations`/`views`; `isWireV2`, `hasLegacyFlatContent`,
  `readFlatDiagramSpecFromYMaps`, `upgradeWireToV2`, migration inside `ensureDocShape`,
  duplicate write paths (`yWriteNode`/`yWriteEdge`/`writeNodeV2`/`writeEdgeV2` vs
  `yWriteElement`/`yWriteViewNode`). ~2500 lines partly exist to serve both shapes.
- Legacy alias element types `SERVICE, DATABASE, QUEUE, GATEWAY, CACHE, CLIENT,
  EXTERNAL` in `arch-types.ts` ("legacy alias names … for older fixtures"),
  `LEGACY_ALIAS_TYPES` filtering in the client dropdown, `NODE_TYPES` legacy colour
  table in `arch-render/src/editor/constants.ts`. **All six `tools/fixtures/arch-diagram/*.archjson`
  fixtures use alias types**; only the demo workspace model uses canonical types.
- `DiagramSpec` is referenced by 24 source files; ~219 `legacy|v1|v2|DiagramSpec`
  mentions in non-test code.
- Docs drift: `docs/ARCH-DIAGRAM-MODEL-FOR-AI.md` claims `loadArchProject` "still
  accepts legacy v1 … and migrates them in memory" — false for the current code.
  `ARCHJSON-LLM-PLAYBOOK.md`, the agent system prompt and `.cursor/rules` all speak
  "v2" and list alias types.

The flat shape is legitimately needed as the **internal resolved render model**
(project + view → drawable nodes/edges). The debt is that it doubles as a file/wire
format with its own parsers, converters and history.

### 2.2 God objects

- `apps/workspace/src/client/collab-app.ts` — 5204 lines, one exported
  `mountCollabFromDocument()` containing ~100 inner functions: canvas gestures,
  selection, connect mode, route editing, groups, time layers, library, agent panel,
  exports, identity, undo, modals. Untestable in isolation; every UI change touches it.
- `packages/arch-collab/src/y-arch-sync.ts` — 2533 lines mixing wire shape, domain
  operations, composite geometry, view CRUD and **UI state** (active view/layer,
  compare mode) in one module.
- `apps/workspace/src/main.ts` — 883 lines: static serving, REST API, agent SSE,
  Yjs read-write + read-only WS, LevelDB persistence, autosave, CORS, meta injection.
  No route table, no middleware, no tests.

### 2.3 Package boundaries are declared, not enforced

- Manifests declare `workspace:*` dependencies and `exports`, and `tsconfig.json` maps
  `@linked-workspace/*` paths — but most code imports through **deep relative paths**:
  the client uses `../../../../packages/arch-core/src/schema/…`, and packages contain
  **re-export shims** (`packages/arch-render/src/schema/arch-project.ts` →
  `../../../arch-core/src/schema/arch-project.js`; same pattern in collab/export/agent;
  `arch-collab/src/editor/*` and `arch-export/src/editor/render-view.ts` → arch-render).
- `scripts/check-boundaries.ts` only inspects **relative** imports against four rules;
  the shims launder cross-package imports, and package-name imports are never checked
  against declared dependencies. The declared dependency graph is therefore fiction.
- Result: no package can be extracted, replaced or tested against a stable API;
  "boundaries pass" gives false confidence.

### 2.4 UI without a system (requirement 4)

Full inventory in [ui-redesign.md](ui-redesign.md). Headlines:

- Three toolbar rows with ~35 buttons, no grouping logic: tool modes, agent, group,
  undo/redo, add-node, import, save, **five separate export buttons** (PNG, SVG,
  .archjson, .md, .mmd), library, fit, clear on row 1; view CRUD, routing, layout,
  minimap, legend, snap, grid, zoom on row 2; time layers + compare on row 3.
- **Duplicated actions**: LIBRARY appears twice (`btn-library`, `btn-library-viewbar`);
  AGENT appears twice (toolbar button + floating `btn-agent-fab`).
- **Hidden behavior**: `.md` export does "all views" on Shift-click (discoverable only
  via tooltip); project rename is a click on a badge; room switching is a text input
  in the bottom status bar.
- **Inconsistent chrome**: uppercase mono text buttons everywhere, two button sizes
  with ad-hoc padding, inline styles in `index.html` (20 `style=` attributes with
  hardcoded px), a hardcoded hex `datalist` palette, legacy CSS variable aliases
  (`--bg`, `--surface`, `--border`, `--text`, `--muted`, `--accent`) kept alive for
  inline styles and JS strings.
- **Hardcoded dimensions** in `app.css`: 260px nav, 118px canvas top, 36px status bar,
  280/360px panels, 28px controls, 12px fonts, 720px breakpoint — none tokenized.
  The colour-policy test (`no-hardcoded-colors.test.ts`) guards colours but has a
  7-file hex allowlist and says nothing about sizes.
- **Shortcuts exist but are invisible**: Ctrl+Z/Y/C/V/D/G/Shift+G, Space, Del, Esc, F,
  Alt-bypass — no help surface, no Ctrl+S, no tool keys.
- **Product quirk inherited from the prototype**: the Base time slice is fully
  read-only (`canEditCanvas()` = `canWrite && activeLayer !== 'base'`); every edit must
  happen inside a time layer. Surprising for daily modelling; needs an explicit decision.
- Signal red is used for danger buttons, dirty badge, error text and the offline dot
  without a per-screen budget.

### 2.5 Configuration is not 12-factor (requirement 3)

- `process.env` reads are scattered across library code: `opa-client.ts`
  (`OPA_ALLOW_URL`, `OPA_TIMEOUT_MS`, `OPA_FAIL_OPEN`, `OPA_CACHE_TTL_MS`),
  `verify-principal.ts` (`COLLAB_JWT_SECRET`, `COLLAB_TRUST_PROXY_HEADERS`),
  `run-diagram-agent.ts` (`OPENAI_BASE_URL`, `AGENT_OPENAI_BASE_URL`, `OPENAI_API_KEY`,
  `AGENT_OPENAI_API_KEY`, `AGENTGATEWAY_USER_ID`, …), `main.ts`, `config.ts`.
- **Hardcoded LLM defaults**: `DEFAULT_BASE_URL = 'http://127.0.0.1:1234/v1'` and
  fallback API key `'lm-studio'` in `run-diagram-agent.ts` — a specific local tool is
  the implicit default provider.
- Duplicate/legacy env names: `PORT` vs `COLLAB_PORT`, `DATA_DIR` vs `WORKSPACE`,
  `OPENAI_BASE_URL` vs `AGENT_OPENAI_BASE_URL`, `AGENT_USER_ID` vs `AGENTGATEWAY_USER_ID`.
- `.env.example` documents only a subset; no validation, no single config module,
  no fail-fast on bad values.

### 2.6 Auth and policy: seams exist implicitly, with a hole

- `verifyPrincipal` supports HS256 shared-secret JWT, trusted proxy headers
  (`COLLAB_TRUST_PROXY_HEADERS=1`), mTLS CN, else anonymous. No OIDC/JWKS path —
  Keycloak integration would require new code inside the collab package.
- OPA client is embedded in `arch-collab`; allow-all when `OPA_ALLOW_URL` unset is
  exactly the desired default, but the port is not explicit and redaction issues
  one policy call **per node per field** (cached 1.5 s) — expensive on large models.
- **REST writes are unguarded**: `/api/models` PUT/save and `/api/pages` PUT/DELETE in
  `handleApi` never call `verifyPrincipal`/`policyAllow`. Only WS join, agent POST,
  `/snapshot` and `/whoami` check policy. With OPA enabled, model/page writes still
  bypass it.
- CORS defaults to `*` on every JSON response (`agentCorsHeaders`).
- Auth/policy types live in `arch-collab/src/auth` although they protect the whole
  app, not just collab.

### 2.7 Dead and prototype code

- `tools/poc/arch-editor.html` (1283 lines): a saved copy of the original prototype.
  **Line 2 contains a `saved from url` comment pointing at a private experiment host**
  — a leak the current `check-forbidden.sh` patterns do not catch. Must be deleted.
- Lightpanda path is dead: the CLI exports markdown directly; `lightpanda-failure.ts`
  (+ test), `render-diagram-html.ts` semantic HTML (used only by its own test),
  `docs/LIGHTPANDA.md` and `.cursor/rules` references to a non-existent
  `markdown-export/` directory remain.
- `ARCH_ELEMENT_TYPES` deprecated alias, `resolveKindFromElementType` deprecated,
  `detectArchJsonVersion`, `NODE_TYPES` legacy table, 2 obsolete vitest snapshots.
- Agent prompt references `ideas/system-prompt.md` — a gitignored private directory;
  `REFERENCE_ARCHJSON_FILES` lists `sample.archjson` twice.
- `docker-compose.gateway.yml` + `infra/apisix`: APISIX upstreams point at `arch:8080`
  while the compose service is named `linked-workspace` — the overlay cannot resolve
  its upstream as shipped. OPAL server/client add moving parts the product does not need.

### 2.8 Tooling and docs inconsistencies

- No `dev` script, no watch mode: development requires `bun run build` before
  `bun run start`, and every client edit needs a manual rebuild.
- `demo.sh` runs `bun test` while the project standard is vitest (`bun run test`);
  both happen to pass today via Bun's compat layer, but snapshot handling differs.
  `TOOLCHAIN.md` and `AGENTS.md` also say `bun test`.
- `demo.sh` writes fixed `/tmp/arch-demo-*` files and uses `pkill -f`; the screenshot
  script assumes an already-running server on :8080, suggests **chmod on fixtures**
  and uses random debug ports — against the stated rules (temp Yjs dir, no chmod).
- `Dockerfile` runs as root, seeds demo data into the image; fine for a demo, but the
  deployment story (Keycloak/APISIX/agentgateway/OPA) is spread across DOCKER.md,
  POLICY.md, infra/ and a broken overlay instead of one `docs/deployment.md`.
- README/AGENTS/TOOLCHAIN repeat commands in three places; drift is already visible.

### 2.9 Duplication

| Thing | Copies |
|---|---|
| `escapeHtml` | `shell.ts`, `wikilinks.ts`, `render-diagram-html.ts` (3×) |
| Schema access | re-export shims in 4 packages (13 files) |
| `render-view`/`constants`/`state`/`time-layer-resolve` | shims in collab + export |
| Brand colours as hex | `brand-tokens.css` (source) + `theme.ts` light/dark fallback tables + `arch-types.ts` defaults + `constants.ts` + `display-name.ts` + `collab-app.ts` swatches + `index.html` datalist (7 allowlisted copies, drift risk) |
| Markdown rendering | wiki subset (`wikilinks.ts`) vs diagram export (`render-diagram-markdown.ts`) — different engines, overlapping syntax |
| Flow select options | `index.html` ×3 (connect, edge, selection) |

### 2.10 Test gaps

- No tests for `main.ts` (HTTP routes, WS auth, autosave, hydration) — the riskiest
  integration surface.
- Client logic is untestable while it lives in one mount function; only `theme.ts` and
  `display-name.ts` have tests.
- Golden PNG covers one fixture (`sample.archjson`); markdown snapshots are stale
  (2 obsolete entries).
- vitest runs in `node` environment; no DOM-level coverage (acceptable if client logic
  is split into pure modules).

## 3. Disposition summary

| Area | Disposition |
|---|---|
| Semantic model, views, time layers, composites | keep, single format, drop legacy vocabulary |
| Flat render model | keep as internal `RenderView` type; delete file-format parsers/converters |
| Yjs collab | keep; single wire shape; split module; baseline editable (ADR-008) |
| Draw pipeline, headless PNG/SVG | keep; theme fallbacks generated from brand tokens |
| Agent | keep; options injected, no env reads inside, no hardcoded provider defaults |
| Auth/policy | extract to explicit ports + adapters (no-auth / allow-all defaults) |
| Packages | real boundaries: name imports, no shims, checker validates manifests |
| Client/server | split god objects into modules; server gets a route table + tests |
| UI | new layout + design system per ui-redesign.md |
| PoC, Lightpanda, OPAL overlay, broken APISIX infra | delete |
| Config | one zod-validated env schema per entry point; libraries take options |
| Docs | rewrite to current state; no "was v1" history |
