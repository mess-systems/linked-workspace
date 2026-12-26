# linked-workspace from mess.systems

**linked-workspace from mess.systems** is an open, self-hosted workspace for architecture design and documentation. The architecture model, the diagrams and the wiki live together: a diagram is a view of the model, not a detached picture, and a wiki page can link to an element or embed a view. The model is stored as files you can keep in git and check in CI. People edit the canvas together. An optional agent can propose a change; a person reviews it and applies it.

> The product name is `linked-workspace`. The CLI is `mess-arch`. Internal packages keep the `arch-` prefix. The model is a single `.archjson` schema; its revision is declared by the document's `$schema` value.

The software is licensed under [AGPL-3.0-only](LICENSE). Documentation, ADRs and example models are under [CC BY 4.0](LICENSE-docs).

Choose your entry point: [For leaders](#for-leaders) or [For engineers](#for-engineers). To see it run: [Quick start](#quick-start).

## For leaders

**The problem.** The agreed picture of a system is usually spread across several drawing tools, a wiki and a set of tickets. Agents that already help with delivery only see what someone pasted into a prompt. Nobody hid the picture; it was never collected in one place.

**What this first version shows.**

- One workspace where the model, the diagrams and the pages stay linked.
- Changes go through files, so they can be reviewed like code.
- Several people can edit a diagram at the same time.
- An agent may propose a change. It does not apply the change itself.
- A demo runs inside the private network at `demo.gov.ext.svc.mess.systems`, reachable after connecting through `vpn.mess.systems`: no sign-in, temporary data, the built-in agent off. You can also run the workspace yourself.

**What it costs.** The software is free (AGPL-3.0-only). You need a machine that can run [Bun](https://bun.sh), or Docker. The optional agent uses an OpenAI-compatible API that you configure; without that configuration the rest of the product still works.

**What it is not.** Not a managed multi-user service for other people's models, not a replacement for every modelling tool, not an official ArchiMate tool. It can work with an ArchiMate-style type catalog that you supply. "ArchiMate" is used only as an adjective for that style of model.

## For engineers

- **Model as files.** A project is an `.archjson` document: elements, relations and views. Wiki pages are Markdown, with `[[Page]]`, `![[model:view]]` and `[[el:id]]` links.
- **One process.** `apps/workspace` serves the UI, the wiki, the models and a Yjs WebSocket for the live canvas.
- **Headless CLI.** Validate a model, render a PNG, export Markdown, import docker-compose, run the diagram agent. See [AGENTS.md](AGENTS.md).
- **Optional agent.** Set `AGENT_BASE_URL`, `AGENT_API_KEY` and `AGENT_MODEL` to any OpenAI-compatible API, for example `https://llm.example.com/v1`. With those unset, agent features stay off.
- **Optional auth/policy.** `AUTH_MODE` (no-auth / oidc / proxy-headers) and `POLICY_MODE` (allow-all / opa) plug in external identity and policy. See [docs/deployment.md](docs/deployment.md).
- **Type catalog.** Element and relation types are not the ArchiMate specification. The repository ships an example catalog of type names and layers in [`metamodel/archimate-4.json`](metamodel/archimate-4.json). You may replace it with your own catalog. The kernel does not bundle specification text.

## Quick start

Requirements: [Bun](https://bun.sh) 1.4.4 (see `.bun-version`). No network is needed for the demo, and the agent stays off unless you configure an API.

```sh
bun install
./demo.sh        # validate the demo model, render a view, start the workspace briefly, run the tests
bun test
bun run start    # then open http://localhost:8080/
```

What `demo.sh` shows:

1. The fictional mess.systems model in `tools/fixtures/workspace/` validates.
2. A view is rendered to PNG without a browser.
3. The workspace starts, serves the welcome page and reports a healthy status, then stops.
4. The test suite runs.

Use your own workspace:

```sh
DATA_DIR=/path/to/my-workspace bun run start
# or a named target from targets/:
bun run start -- --target demo
```

```sh
bun run mess-arch -- validate:archjson --target demo mess-systems.archjson
bun run render:fixture -- --input tools/fixtures/arch-diagram/sample.archjson --out /tmp/view.png
```

`validate:archjson`, `render:fixture`, `export:markdown` and `export:diagram-doc` accept `--json`: the run then prints exactly one JSON object on stdout (exit code still signals failure). Common fields: `ok` (boolean) and `errors` (array of the [error shape](#model-ids-and-error-format) with `code`, `message`, optional `hint`). Command-specific fields: `validate:archjson` adds `path`; `render:fixture` adds `input`, `out`, `viewId`, `bytes`, `sha256`; `export:markdown` adds `input`, `out`, `bytes`, and `png` when `--with-png`; `export:diagram-doc` adds `input`, `out`, `png`, `bytes`.

Docker:

```sh
docker compose up --build
# → http://localhost:8080/
```

## Demo

A demo runs inside the private network at `demo.gov.ext.svc.mess.systems`, reachable after connecting through `vpn.mess.systems`. One temporary session per visitor: no sign-in, no account, and everything you draw is yours alone and is removed when the session ends (after 3 minutes without activity, 20 minutes at most, at most 3 sessions at once). The built-in diagram agent is off in the demo; connect your own agent through the MCP address shown in the "Connect your agent" panel. The footer names the AGPL-3.0-only licence and links the exact source commit that runs. Details and limits: [docs/demo-operations.md](docs/demo-operations.md) and [ADR-020](docs/adr/ADR-020-public-demo-on-cloudflare.md). Run your own instance for anything private; see the warning below.

Do not publish an instance to the internet until authentication and CORS are in place (planned, not in this version). Behind your own reverse proxy, restrict who can reach it. The demo at `demo.gov.ext.svc.mess.systems` is not public either: it is reachable only inside the private network, and it runs each visitor in an isolated container with no outbound network.

## Connect an agent (MCP)

The workspace speaks the Model Context Protocol, revision 2026-07-28
([specification source](https://github.com/modelcontextprotocol/modelcontextprotocol/tree/main/docs/specification/2026-07-28)) on the official TypeScript SDK. The full agent guide with recipes (connect, list and read, validate, act, review, create a model, verify with a rendered PNG, error codes) is [docs/agents.md](docs/agents.md).

Client requirement: use `@modelcontextprotocol/client` >= 2.4 with the revision pinned
(`versionNegotiation: { mode: { pin: '2026-07-28' } }`). The HTTP endpoint serves only the
2026-07-28 revision envelope; a plain JSON-RPC `initialize` without `_meta` is rejected with
an explanatory error. Legacy revisions are not supported and will not be added.

The preview stand (`bun run preview`) uses a throwaway data directory; nothing in it survives a restart. To keep a workspace, run with a persistent `DATA_DIR` (or pass `--workspace <dir>` to `mess-arch mcp`) and keep that directory; models are plain `.archjson` files, so they show up in git.

Two transports:

```sh
# Streamable HTTP from a running workspace (review stand: bun run preview prints the address):
#   http://127.0.0.1:8080/mcp
# stdio, workspace directory as the only data root:
bun run mess-arch -- mcp -- --workspace /path/to/workspace
```

Canvas and lifecycle tools:

- `canvas_snapshot`: full view of one model (elements with tags and documentation, relations with labels, layout with container membership, view metadata, catalog, allowed operations, pending proposals). Gate fields with `include`; omit `include` for all. Read-only.
- `list_models`: models the caller may read (`id`, `name`, `views`, `revision`). Read-only.
- `get_model`: the whole document, or one view with the same fidelity as `canvas_snapshot` when `viewId` is set. Read-only.
- `proposal_list` / `proposal_get`: proposal status (`open` / `accepted` / `rejected`), `stale`, author, client, decision and timestamps. Read-only.
- `validate_operations`: same validation and preview as `canvas_act`, creates nothing. Needs edit access.
- `canvas_act`: validates operations and creates **one proposal** with a preview. With `dryRun: true`, returns the preview only and creates no proposal. Never changes the `.archjson` file or the canvas; a person accepts or rejects in the Proposal review panel.
- `render_png`: renders one view of a model to a PNG image (image content plus `{ modelId, viewId, bytes, sha256 }`). Read-only.
- `model_create`: proposes a **new model** (`{name, templateId? | archjson, reason, source}`) as one `model_create` proposal with the full document, a diff summary and a rendered PNG preview. The target model id is `<templateId>-<slug of name>`; the model is created only when a person accepts.
- `canvas_import`: proposes replacing an existing model with a whole `.archjson` document as one proposal against one `baseRevision` (`{modelId, baseRevision, archjson, reason, source}`), not limited by the 200-operation cap and bounded by `LW_IMPORT_MAX_BYTES` (`TOO_LARGE` over the limit). A stale import cannot be accepted.

`initialize` returns instructions that name this workspace, list models, and describe the propose-then-review workflow.

Access levels `read` and `edit` come from the policy engine: without `edit`, `canvas_act` and `validate_operations` are not listed and a direct call is denied like a canvas write. MCP sessions without an authenticated principal are `agent` principals and may propose, but only a `human` accepts. Every proposal carries its provenance (principal, MCP client name/version, source kind, reason, evidence, confidence) and is stored as a file under `.proposals/<modelId>/` next to the model, visible in git. At most 20 open proposals per principal (`OPEN_PROPOSAL_LIMIT`, see `docs/deployment.md`).

## Write path and UI session

Every model write goes through one path: validate, apply to the open room when one exists, persist (with history), audit. Callers: `PUT /api/models/:id`, `POST /api/models/:id/save`, `POST /api/models/:id/import`, template instantiate, and accepting a proposal. Responses include `applied` (`room` or `file`) and `revision` (the `modelRevision` hash). Send `If-Match: <revision>` to refuse a stale write with `409 CONFLICT`; a missing `If-Match` is allowed.

`GET /api/models/:id/export?format=archjson|markdown|png` exports with the same libraries as the editor Export menu (`view` selects the PNG / Markdown view; default is the first view).

When the server serves the editor HTML it sets an `HttpOnly; SameSite=Strict; Path=/` cookie named `lw_ui` (random per process). A REST request that carries that cookie, and a same-origin `Origin` when the header is present, is treated as the human principal of the current auth mode. In `no-auth` mode a REST caller without the cookie is an `agent` principal with id `rest-anonymous`. Agents cannot `PUT` / `save` / `import` (`403 AGENT_WRITE_REQUIRES_PROPOSAL`, hint names `canvas_act`) and cannot accept or reject proposals (`403 FORBIDDEN`). This separates the browser UI from scripted callers on the same machine; it is not authentication. First-party tests load `/` once to obtain the cookie before REST writes; `mess-arch` and other file tools keep writing through the filesystem.

## Events and idempotency (agents)

`GET /api/events` is a server-sent events stream for agents (needs read access). Event types: `models.changed` (`id`, `revision`, `source`), `proposal.decided` (`proposalId`, `status`, `by`), `model.created`. The server keeps the last 500 events or 10 minutes in memory per process; send `Last-Event-ID: <id>` to replay everything after that id. An unknown `Last-Event-ID` replays nothing; resync with `canvas_snapshot`, which carries the current `revision`. The stream sends a ping every 25 s so proxies do not close it.

`canvas_act` accepts an optional `idempotencyKey` (`[A-Za-z0-9._-]{1,128}`). Retrying the same key with the same body returns the original proposal with `idempotentReplay: true` and creates no new proposal or audit entry; the same key with a different body is refused with `CONFLICT`.

## Model ids and error format

Model ids are readable and stable: `<templateId>-<slug of the model name>`, where the slug is the model name lowercased with every run of characters outside `[a-z0-9]` replaced by one `-`. The id is the file name, so a restart that keeps the data directory keeps every id. Duplicate model names (case-insensitive, after trimming) are rejected with `DUPLICATE_NAME`.

Every HTTP endpoint and MCP tool returns errors in one shape, published as [`schemas/errors/error.json`](schemas/errors/error.json):

```json
{ "code": "MODEL_NOT_FOUND", "message": "Model not found", "hint": "List the available models with GET /api/models, then retry with one of those ids.", "details": { "available": [{ "id": "...", "name": "..." }] } }
```

`code` is UPPER_SNAKE_CASE. MCP tool errors carry the same object as `structuredContent` with `isError: true`.

## Architecture

```mermaid
flowchart LR
  Person["Person"] --> UI["Workspace UI"]
  Agent["Agent"] -->|"proposes a change"| UI
  UI --> Server["Workspace process"]
  Server --> Files["Model, wiki and views in git"]
  Server --> Collab["Live canvas sync"]
  CLI["mess-arch CLI"] --> Files
  CI["CI"] --> CLI
```

Packages: `arch-core`, `arch-render`, `arch-export`, `arch-import`, `arch-collab`, `arch-agent`, `arch-cli`, and the `workspace` application.

## Themes

The UI follows the [mess.systems brand](https://github.com/mess-systems/brand): light and dark themes, system preference by default, and a System / Light / Dark switch in the sidebar. PNG/SVG export uses the light palette by default. Details and contrast notes: [docs/branding.md](docs/branding.md). Refresh the gallery with `bun run screenshots`.

<table>
  <tr>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/welcome-dark.png">
        <img src="docs/screenshots/welcome-light.png" alt="Welcome page in the workspace wiki">
      </picture>
    </td>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/canvas-dark.png">
        <img src="docs/screenshots/canvas-light.png" alt="Architecture canvas with the system context view">
      </picture>
    </td>
  </tr>
  <tr>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/editing-dark.png">
        <img src="docs/screenshots/editing-light.png" alt="Inspector open on a selected element">
      </picture>
    </td>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/wiki-dark.png">
        <img src="docs/screenshots/wiki-light.png" alt="Wiki page with links and literal code tokens">
      </picture>
    </td>
  </tr>
  <tr>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/export-dark.png">
        <img src="docs/screenshots/export-light.png" alt="Export menu open on the canvas">
      </picture>
    </td>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/review-dark.png">
        <img src="docs/screenshots/review-light.png" alt="Proposal review panel with a pending agent change">
      </picture>
    </td>
  </tr>
</table>

## Documentation

| Document | Contents |
|---|---|
| [AGENTS.md](AGENTS.md) | Commands, tests and project conventions |
| [docs/adr](docs/adr) | Decisions, including licence, name, repository and AI policy |
| [docs/branding.md](docs/branding.md) | Brand tokens, themes, signal rules |
| [CONTRIBUTING.md](CONTRIBUTING.md) | DCO and how to propose a change |
| [SECURITY.md](SECURITY.md) | How to report a vulnerability |
| [docs/TOOLCHAIN.md](docs/TOOLCHAIN.md) | Bun, build and headless PNG |
| [docs/deployment.md](docs/deployment.md) | Container, configuration and the external-component contour |
| [metamodel/README.md](metamodel/README.md) | User-supplied type catalog |

## Name

The product name is **linked-workspace**. In text we write “linked-workspace from mess.systems”. The repository is `mess-systems/linked-workspace`. The CLI is `mess-arch`. Internal packages keep the `arch-` prefix, and the model file format remains `.archjson`. See [docs/adr/ADR-002-name-and-platform-x.md](docs/adr/ADR-002-name-and-platform-x.md).

A demo runs inside the private network at `demo.gov.ext.svc.mess.systems`, reachable after connecting through `vpn.mess.systems`. Each visitor gets a temporary, isolated session: no sign-in and no account, everything you type is visible only to you and is deleted when the session ends, and the built-in diagram agent is off (you can connect your own agent to the session's MCP address). The demo address is for linked-workspace only ([ADR-020](docs/adr/ADR-020-public-demo-on-cloudflare.md)). A working instance for your own models, if one is published later, follows the mess.systems naming standard: `app.linked-workspace.x.mess.systems`. Access is controlled by the deployment's identity provider and policy.
