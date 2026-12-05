# Target architecture

Design goals: one model format with no history; packages with real, enforced
boundaries; explicit seams for authentication, policy and the AI gateway; 12-factor
configuration; a modular client and server; one deployment artifact that composes
with external infrastructure instead of embedding it.

Decisions are recorded in [../adr/](../adr/) as ADR-006 to ADR-015. This document describes the resulting shape.

## 1. Package layout and responsibilities

Names keep the `arch-` prefix (existing product decision ADR-002). All packages are private workspace
packages under the `@linked-workspace/` scope. **Imports use package names only**
(`@linked-workspace/arch-core`); deep relative imports across packages and re-export
shims are deleted. Each package exposes a single `src/index.ts` public API.

| Package | Responsibility | Depends on |
|---|---|---|
| `arch-core` | Model schema (Zod), validation, time-layer composition, type catalog, `.archjson` IO, target config | — |
| `arch-render` | Resolved view model (`RenderView`), draw pipeline (canvas/SVG/headless PNG), geometry, hit-testing, theme resolution, export layout | core |
| `arch-export` | Markdown / Mermaid / combined-doc export | core, render |
| `arch-import` | docker-compose → model | core |
| `arch-collab` | Yjs document binding: single wire shape, project/view/time-layer/composite operations, subscriptions | core, render |
| `arch-access` | **New.** Principal type, `AuthProvider` port (no-auth, proxy-headers, OIDC adapters), `PolicyEngine` port (allow-all, OPA adapters) | — |
| `arch-agent` | Agent runner, tools, SSE event types; all provider settings injected as options | core, render |
| `arch-cli` | `mess-arch` command dispatcher | core, render, export, import, agent |
| `apps/workspace` | Composition root: server (HTTP/WS/static/persistence/autosave) + browser client (shell, editor, panels) | all of the above |

Rules enforced by `scripts/check-boundaries.ts` (rewritten):

1. Every cross-package import specifier must be a package name present in the
   importing package's `dependencies` (relative imports only within the same package).
2. The dependency table above is the allowed graph (no cycles; `arch-core` and
   `arch-access` import nothing internal).
3. Library packages (`arch-*`) must not read `process.env` — configuration is passed
   in as options. Only `apps/workspace` composition roots and `arch-cli` read env.

```mermaid
flowchart TD
  subgraph app["apps/workspace (composition root)"]
    server["server: HTTP + WS + static + autosave"]
    client["client: shell + editor + panels"]
    cfg["env config (zod-validated)"]
  end
  core["arch-core: model, schema, time layers, IO"]
  render["arch-render: draw pipeline, RenderView, theme"]
  export["arch-export: markdown / mermaid"]
  importc["arch-import: compose"]
  collab["arch-collab: Yjs binding"]
  access["arch-access: auth + policy ports/adapters"]
  agent["arch-agent: runner + tools (options only)"]
  cli["arch-cli: mess-arch"]

  server --> collab
  server --> access
  server --> agent
  server --> export
  server --> core
  client --> collab
  client --> render
  client --> export
  client --> core
  cfg --> server
  cfg --> agent
  collab --> core
  collab --> render
  render --> core
  export --> core
  export --> render
  importc --> core
  agent --> core
  agent --> render
  cli --> core
  cli --> render
  cli --> export
  cli --> importc
  cli --> agent
```

## 2. Data model — one format, no history

### 2.1 On-disk `.archjson`

The schema in `arch-core` is the single contract. Changes from today:

- **No `version` field.** The format is whatever the schema accepts; there is no
  version negotiation, no migration, no v1/v2 vocabulary anywhere (ADR-006).
- Elements, relations, views, optional `timeLayers`, presentation defaults — unchanged
  semantics (they are good).
- **Canonical element types only.** Legacy aliases (`SERVICE`, `DATABASE`, `QUEUE`,
  `GATEWAY`, `CACHE`, `CLIENT`, `EXTERNAL`) are removed from the catalog; fixtures are
  migrated to canonical types (mapping table in plan.md, step 2).
- `metamodel/archimate-3.2.json` stays the example catalog; the sync test keeps the
  TS table and the JSON equal.

### 2.2 Internal resolved view model

`DiagramSpec` is renamed to **`RenderView`** (`RenderNode` / `RenderEdge`) and moves to
`arch-render` as a pure output type of `resolveRenderModel(project, viewId, opts)`.
It has **no parsers, no serializers, no file presence** — it exists only between the
resolver and the draw pipeline. `arch-core` no longer exports any flat diagram type.

### 2.3 Yjs wire

One document shape: `meta`, `elements`, `relations`, `views`, `timeLayers`.
The flat `nodes`/`edges` maps, `upgradeWireToV2`, `hasLegacyFlatContent` and the
duplicate write paths are deleted. `meta` keeps UI session state (active view, active
layer, compare mode, project name) without a version marker. Old LevelDB data is not
migrated — dev persistence directories are disposable (ADR-006).

`y-arch-sync.ts` splits into focused modules inside `arch-collab`:

| Module | Contents |
|---|---|
| `doc-shape.ts` | keys, `ensureDocShape`, meta accessors |
| `project-binding.ts` | project ⇄ YDoc read/write, subscriptions |
| `view-ops.ts` | view CRUD, viewNode/viewEdge writes and patches, routing |
| `time-layer-ops.ts` | layer CRUD, deltas, patches, lineage |
| `composite-ops.ts` | frame/bundle creation, membership, collapse, moves |
| `session-state.ts` | active view/layer, compare mode subscriptions |

### 2.4 Baseline editing

The Base slice becomes directly editable (add/move/delete write baseline records);
time layers remain optional evolution overlays with the existing delta semantics.
The prototype rule "no edits on Base" is dropped (ADR-013, ui-redesign.md section 6).

## 3. Seams

### 3.1 Authentication (`arch-access`)

```ts
type Principal = { type: 'human' | 'agent' | 'anonymous'; id: string; role: string; authenticated: boolean };
interface AuthProvider { authenticate(req: IncomingMessage): Promise<Principal | null> }
```

| Adapter | When | Behaviour |
|---|---|---|
| `no-auth` (default) | local dev | returns a local principal with full access; no external calls |
| `proxy-headers` | behind APISIX | trusts `X-Principal-*` only when explicitly enabled and the peer is the configured gateway |
| `oidc` | direct Keycloak | verifies RS256 bearer JWTs against JWKS (issuer/audience from config), maps claims → Principal |

Selection via `AUTH_MODE=no-auth|proxy-headers|oidc`. HS256 shared-secret JWT and
mTLS-CN paths are removed from the app (the gateway terminates those). The OIDC
adapter is implemented with `node:crypto` (no new dependency) and tested against
locally generated keys; wiring a live Keycloak is deployment configuration, not app
code (ADR-009).

### 3.2 Policy (`arch-access`)

```ts
type PolicyInput = { action: string; resource: Record<string, unknown>; principal: Principal };
interface PolicyEngine {
  allow(input: PolicyInput): Promise<boolean>;
  redact(view: RenderView, input: PolicyInput): Promise<RenderView>;
}
```

| Adapter | When | Behaviour |
|---|---|---|
| `allow-all` (default) | local dev | every action allowed, no redaction |
| `opa` | contour | POST to `OPA_ALLOW_URL` with timeout; fail-closed unless `OPA_FAIL_OPEN=1`; TTL cache; batched redaction (one call per node/edge with field list, not per field) |

**Every entry point goes through the same check**: REST reads/writes (models, pages),
WS join/write, agent runs, snapshot, whoami. This closes the current hole where REST
writes bypass policy. Example Rego moves to `deploy/opa/` (ADR-010, ADR-014).

### 3.3 AI gateway (`arch-agent`)

The runner takes options only: `{ baseURL, apiKey, modelId, timeoutMs, identityHeaders }`.
No `process.env` inside the package, **no default provider URL or key**. The server
composition root builds these from `AGENT_BASE_URL`, `AGENT_API_KEY`, `AGENT_MODEL`,
`AGENT_TIMEOUT_MS`, `AGENT_USER_ID`, `AGENT_SESSION_ID`; when `AGENT_MODEL` is unset
the agent is off and the UI shows it. In the contour, `AGENT_BASE_URL` points at
agentgateway (LLM/MCP traffic only); the app never talks to Keycloak/APISIX/OPA
directly — it only sees their effects through the seams above. A future MCP server
reuses the same configuration pattern (ADR-011).

## 4. Configuration (12-factor)

One zod-validated env schema per entry point (`apps/workspace/src/server/config.ts`,
`arch-cli` target resolution). Libraries receive plain options. Rules:

- Single names: `PORT` (drop `COLLAB_PORT`), `DATA_DIR` (drop `WORKSPACE`),
  `AGENT_BASE_URL`/`AGENT_API_KEY` (drop `OPENAI_*`/`AGENT_OPENAI_*` aliases).
- Groups: server (`PORT`, `DATA_DIR`, `PERSISTENCE_DIR`, `LINKED_WORKSPACE_TARGET`,
  `AUTOSAVE_MS`, `CORS_ORIGIN`, `REPO_ROOT`), access (`AUTH_MODE`, `OIDC_ISSUER`,
  `OIDC_AUDIENCE`, `OIDC_JWKS_URL`, `TRUST_PROXY_HEADERS`, `POLICY_MODE`,
  `OPA_ALLOW_URL`, `OPA_TIMEOUT_MS`, `OPA_FAIL_OPEN`, `OPA_CACHE_TTL_MS`),
  agent (`AGENT_*`).
- Invalid values fail at startup with a readable message. `.env.example` lists every
  variable with defaults. No host is hardcoded anywhere; the only implicit address is
  the bind port.

## 5. Application structure

### 5.1 Server (`apps/workspace/src/server/`)

| Module | Responsibility |
|---|---|
| `index.ts` | composition root: config → access → persistence → routes → listen |
| `config.ts` | env schema |
| `http/routes.ts` | route table: workspace, models, pages, agent, health, snapshot, whoami |
| `http/static.ts` | static files, SPA fallback, meta injection, cache headers |
| `ws/sync.ts` | read-write Yjs connection (y-websocket utils, single yjs copy) |
| `ws/readonly.ts` | redacted projection connection |
| `persistence.ts` | LevelDB provider (optional), hydrate/save, debounced autosave |

All handlers receive `{ auth, policy, workspace, agent }` — no module-level env reads.
Route handlers get integration tests (real HTTP against an ephemeral port, temp dirs).

### 5.2 Client (`apps/workspace/src/client/`)

| Module | Responsibility |
|---|---|
| `main.ts` | boot: theme, shell, editor mount |
| `shell.ts` | nav, routing (hash), page pane |
| `api.ts` | typed fetch client for the REST API |
| `editor/controller.ts` | canvas lifecycle, viewport, render loop |
| `editor/selection.ts` | selection, marquee, move/resize, clipboard |
| `editor/connect.ts` | connect mode, relation popup |
| `editor/route-edit.ts` | waypoint editing |
| `editor/groups.ts` | frames/bundles |
| `editor/time-layers.ts` | layer strip, compare |
| `editor/inspector.ts` | element/edge edit popups, selection toolbar |
| `panels/library.ts`, `panels/agent.ts` | right-dock panels |
| `ui/toolbar.ts`, `ui/topbar.ts`, `ui/statusbar.ts`, `ui/menus.ts`, `ui/modals.ts` | design-system components |
| `ui/shortcuts.ts` | one keymap registry + help dialog |
| `theme.ts`, `identity.ts` | unchanged roles |

State flows one way: Yjs doc → subscriptions → editor state → render. UI modules
dispatch intents to editor modules; editor modules call `arch-collab` operations.
No module reaches into another's DOM. Target: no file above ~500 lines.

## 6. Runtime view

```mermaid
flowchart LR
  Browser["Browser (UI)"]
  subgraph contour["Future compose contour (external, configured)"]
    APISIX["Apache APISIX (edge, OIDC via Keycloak)"]
    Keycloak["Keycloak (OIDC)"]
    AGW["agentgateway (LLM/MCP only)"]
    OPA["OPA (policies)"]
    LLM["LLM provider"]
  end
  subgraph appproc["linked-workspace (one Bun process)"]
    HTTP["HTTP routes + static"]
    WS["Yjs WebSocket"]
    AuthSeam["AuthProvider seam"]
    PolicySeam["PolicyEngine seam"]
    AgentSeam["Agent options seam"]
    Files["Workspace files: .archjson + wiki"]
    YjsStore["Yjs persistence (LevelDB)"]
  end

  Browser -->|"dev: direct"| HTTP
  Browser -->|"contour"| APISIX --> HTTP
  APISIX -.->|"OIDC redirect"| Keycloak
  HTTP --> AuthSeam
  WS --> AuthSeam
  AuthSeam -->|"proxy-headers / oidc"| APISIX
  HTTP --> PolicySeam
  WS --> PolicySeam
  PolicySeam -->|"opa adapter"| OPA
  HTTP --> AgentSeam -->|"AGENT_BASE_URL"| AGW --> LLM
  HTTP --> Files
  WS --> YjsStore
  WS --> Files
```

Local dev uses the same process with `no-auth` + `allow-all` + agent off; nothing
external is required.

## 7. Deployment shape

- **`Dockerfile`** — the app only (Bun base image, non-root user, built client bundle,
  `DATA_DIR`/`PERSISTENCE_DIR` volumes, healthcheck). No gateway/OPA/Keycloak inside.
- **`docs/deployment.md`** — how to place the app behind APISIX (OIDC with Keycloak,
  header injection → `proxy-headers` mode), point `AGENT_BASE_URL` at agentgateway,
  enable the OPA adapter, and mount workspace data.
- **`deploy/compose.example.yml`** — illustrative wiring of the external components
  (not a maintained full stack).
- **`deploy/opa/`** — example Rego + data for the policy adapter.
- Deleted: `docker-compose.gateway.yml`, `infra/apisix/`, OPAL services,
  `scripts/stack-up.ts` (replaced by plain `docker compose` commands in docs).
- Kept: root `docker-compose.yml` reduced to the single app service for quick start.

## 8. What does not change

- Bun + TypeScript + Zod + Yjs + esbuild + vitest + `@napi-rs/canvas` + Vercel AI SDK
  (ADR-007 explains why keeping them is the justified choice).
- The single-process model, files-on-disk persistence, proposal-only agent,
  fictional demo fixtures, brand token source and sync workflow, DCO/SPDX/licensing.
