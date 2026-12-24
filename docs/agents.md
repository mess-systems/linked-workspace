# Agent guide

How to drive a linked-workspace programmatically. The workspace speaks the
Model Context Protocol, [specification revision
2026-07-28](https://github.com/modelcontextprotocol/modelcontextprotocol/tree/main/docs/specification/2026-07-28),
on the official TypeScript SDK. The same tools are also on the HTTP API the
editor uses (see `README.md`); this page covers the agent (MCP) surface.

## Connect

Two transports:

```sh
# Streamable HTTP from a running workspace (review stand: bun run preview prints the address):
#   http://127.0.0.1:8080/mcp

# stdio, workspace directory as the only data root:
bun run mess-arch -- mcp -- --workspace /path/to/workspace
# models live in <dir>/archjson, proposals in <dir>/archjson/.proposals/<modelId>/
```

`initialize` returns instructions that name the workspace, list its models,
and describe the propose-then-review workflow: agents propose, humans accept.

## Tools

Read-only tools (listed for every principal with read access):

- `list_models`: models the caller may read (`id`, `name`, `views`, `revision`).
- `get_model`: the whole document, or one view with full fidelity when `viewId` is set.
- `canvas_snapshot`: full view of one model: elements with tags and documentation,
  relations with labels, layout with container membership, view metadata, catalog,
  allowed operations, pending proposals. Gate fields with `include`; omit for all.
- `proposal_list` / `proposal_get`: proposal status (`open` / `accepted` / `rejected`),
  `stale`, author, client, decision and timestamps.
- `render_png`: render one view of a model to a PNG. The result carries an image
  content item plus structured content `{ modelId, viewId, bytes, sha256 }`.
  `viewId` omitted means the first view. Use it to verify a change visually.

Edit-gated tools (need `write` access; without it they are not listed and a
direct call is denied):

- `validate_operations`: the same validation and preview as `canvas_act`,
  creates nothing.
- `canvas_act`: validates operations and creates **one proposal** with a preview.
  With `dryRun: true` it returns the preview only and creates no proposal. It never
  changes the `.archjson` file or the canvas; a person accepts or rejects in the
  Proposal review panel. Operations: `add_element`, `update_element`, `add_relation`,
  `remove`, `place`, `auto_layout`. Send the current `revision` as `baseRevision`;
  an optional `idempotencyKey` makes a retry return the original proposal instead of
  creating a second one. Element fields go in `set`: nest custom properties under
  `set.properties` (e.g. `{"provider": "aws", "kind": "subnet"}`); `set` is validated and
  applied identically for `add_element` and `update_element` (lw-chg-027). Icon packs match
  `properties.provider` + `properties.kind` (or the element type); the Rego graph rules use
  the separate `properties["cloud.kind"]` vocabulary.
- `model_create`: propose creating a whole new model from a template id and name,
  or from a raw archjson document; the proposal carries a diff summary and a preview
  PNG, and accepting it creates the model.
- `canvas_import`: propose replacing a whole model with an imported archjson document
  (size-capped); the proposal carries the diff against the current model.
- `describe_type`: catalog metadata for one element or relation type (allowed
  relations, property registry, default size, example).
- `impact_analysis`: read-only upstream/downstream dependency analysis for one
  element (`{modelId, elementId, direction?, maxDepth?}`). Returns impacted
  elements with hop distance, crossed `trustBoundary` transitions, affected
  `owner` values, and linked `docs/` entries. Never mutates the model.
- `doc_list`: list `docs/` ADR and note entries with optional filtering by
  `nodeId`, `viewId`, `kind` (`adr | note`), `status`. Read-only.
- `doc_get`: return one `docs/` entry by path with frontmatter refs and linked
  nodes/views. Read-only.
- `doc_search`: search `docs/` entries by title or path text. Read-only.
- `doc_propose`: propose creating or updating a `docs/` entry (ADR or note)
  via the proposal review path (`{modelId, path, content, reason, source}`).
  Path must be relative to `docs/` and start with `adr/` or `notes/`.
  Content passes the secret-scan gate. Creates a pending proposal; a human
  accepts or rejects it before anything is written to `docs/`. Never writes
  directly.
- `set_view_profile`: set the presentation profile reference of one view
  (`{modelId, viewId, profileId}`). This is the one agent write that is **not**
  a proposal (ADR-022 decision 5): it writes only the view's `profileId` in the
  `.archjson` file and never touches elements, relations or any other model
  data; the semantic fingerprint of the model is unchanged. `profileId` must
  be a known id: a project `presentationProfiles` id or a built-in (`brand`,
  `plain`); unknown ids are rejected with the list of known ids. It is listed
  only when the policy allows this specific write (the OPA policy allows it for
  the agent role), independently of `canvas_act` access, and a direct call is
  denied with `FORBIDDEN` when the policy denies it.

## A full workflow

1. `list_models`, then `canvas_snapshot` (or `get_model`) for the current state and
   `revision`.
2. `validate_operations` with your operations to check them and see the preview.
3. `canvas_act` with `baseRevision` to create the proposal.
4. Poll `proposal_list` / `proposal_get` until a human accepts or rejects it
   (or watch `GET /api/events`, below).
5. `render_png` the view to verify the result as an image.

To create a new model instead, call `model_create` and wait for the accept.

## Events

`GET /api/events` (read access) is a server-sent events stream: `models.changed`
(`id`, `revision`, `source`), `proposal.decided` (`proposalId`, `status`, `by`),
`model.created`. The server replays the last 500 events or 10 minutes when you
send `Last-Event-ID`; an unknown id replays nothing, so resync with
`canvas_snapshot`, which carries the current `revision`.

## Errors

Every tool error is one object, published as
[`schemas/errors/error.json`](../schemas/errors/error.json):
`{ "code": "MODEL_NOT_FOUND", "message": "...", "hint": "...", "details": {...} }`,
returned with `isError: true` and the object as `structuredContent`. Common codes:
`MODEL_NOT_FOUND`, `VALIDATION_FAILED`, `CONFLICT` (stale `baseRevision` or a reused
`idempotencyKey` with a different body), `STALE_PROPOSAL`, `FORBIDDEN`,
`AGENT_WRITE_REQUIRES_PROPOSAL` (agents must propose, not write; the single
exception is `set_view_profile`, which writes only a view's profile reference),
`PROPOSAL_LIMIT`, `TOO_LARGE`.

## Keeping a workspace

The preview stand (`bun run preview`) uses a throwaway data directory; nothing
in it survives a restart. To keep models, run the server (or `mess-arch mcp`)
with a persistent `DATA_DIR` / `--workspace <dir>` and keep that directory under
version control: models are plain `.archjson` files, and proposals are files
under `.proposals/`, so both show up in git diffs.

### Group membership and effective requirements

Use `describe_type` for the active domain (the `layer` field). In `canvas_act`,
propose `set: { "memberIds": ["api"] }` on a `GROUPING` and add an outgoing
`AGGREGATION` to a `REQUIREMENT` or `PRINCIPLE`. Cycles fail validation with
`GROUPING_CYCLE`. Membership applies across views. For a read-only check call
`impact_analysis` with `modelId` and `elementId`. Its `effectiveRequirements`
contains each requirement once, including direct and inherited sources, module
identifiers and project adoption properties.

### Import requirement modules

Run against a local checkout or an extracted release. Pass the matching tag or commit
as `--ref` for pinned source links (default `main`). The adoption file is optional.

```sh
mess-arch import:requirements --root requirements --profile ent-baseline --bind group-a,api --adoption adoption.yaml --server "$WORKSPACE_URL" --model demo
```

The CLI resolves sets, classes and includes locally. It reads the base with `get_model`
and calls `canvas_import` with `requirements` in place of `archjson`. MCP clients can
submit the same object with `module`, `bind` (element IDs) and `items`. Each item has
`requirementId`, `title`, `level`, `status`, `link` and `mode`. Use `inherit`,
`refine` with `by` (comma-separated IDs), or `waive` with `reason`, `owner` and
`review`. The review panel shows additions and updates before a person accepts.

### Graph and ingest

`impact_analysis` returns the containing `views` and all `relations` between reached
elements. Ctrl+F focuses a search result in the editor. Open its inspector to jump
to other views or explore the neighbourhood by depth and relation type. Both graph
displays are read-only.

```sh
mess-arch ingest --adapter compose --input compose.yaml --model demo --server "$WORKSPACE_URL"
```

The server option targets a running workspace via MCP. The model argument is its ID.
The CLI proposes changes against the live revision. A reviewer accepts or rejects the
pending import. Without the server option use `--out proposal.json` and optionally
`--model model.archjson` for file-based drift detection. Operation names are scanned
for secrets before storage.
