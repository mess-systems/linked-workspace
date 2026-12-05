# Design

## Context

The workspace serves `POST /mcp` from `apps/workspace/src/workspace/mcp.ts`: a hand-written JSON-RPC handler with `tools/list`, `tools/call` and `ping`. It has three tools. `read_model` returns a whole model, `validate_archjson` validates a document, `write_model` takes a whole replacement document and stores it in a `Map` in process memory as a "proposal". Calls go through the same PolicyEngine as the canvas (`authorize`, LW-FR-ACC-006) and write calls are audited with source `mcp`. There is no `initialize` handshake, no stdio transport, no view-level read, no operation list, no provenance, and no screen that lists proposals from MCP. The diagram agent in `packages/arch-agent` has its own tool set and a proposal path through the draft banner; it is not touched by this change.

The pattern for the new tools is `tui/agent` in vercel-labs/tui: `snapshot` lists what exists with its state and the actions it takes; `act` runs steps and returns the changes and a new snapshot; a callback decides each step before it runs; every change reports its source. The difference here: `canvas_act` never applies anything. It validates and stores a proposal, and a person applies it through the existing LW-FR-REV-002 path.

Sources checked on 2026-12-05: MCP specification revision 2026-07-28 (https://github.com/modelcontextprotocol/modelcontextprotocol/tree/main/docs/specification/2026-07-28), `tui/agent` guide (https://github.com/vercel-labs/tui/blob/main/apps/docs/content/docs/guides/agents.mdx).

## Goals / Non-Goals

**Goals:**

- Any MCP client connects to a workspace over stdio or Streamable HTTP, reads one view and proposes edits, with no code specific to that client.
- A person sees who proposed what, with evidence and confidence, and applies all, part or none of it.
- The entry point already carries what a later collector needs: source kind, evidence and confidence.
- Read-only principals cannot propose; agents cannot accept.

**Non-Goals:**

- The MCP App with a `ui://` view (`lw-chg-005`), the agentgateway contour (`lw-chg-006`), requirement and delivery nodes (`lw-chg-007`, `lw-chg-008`).
- Collectors, a terminal node, Agent Client Protocol, changes to `packages/arch-agent`.
- Real-time co-editing with an agent on the canvas; the agent sees a snapshot at a revision.

## Decisions

### Transports and SDK

- The server uses the official MCP TypeScript SDK (the `@modelcontextprotocol/server` 2.x line or the legacy `@modelcontextprotocol/sdk`, see Open Questions 13) and its Streamable HTTP and stdio transports. The version is pinned through the `add-dependency` skill and a `DECISIONS-NIGHT.md` entry; `bun.lock` stays on the public registry.
- HTTP: `/mcp` in the existing workspace process, with the SDK handling `POST`, `GET` and `DELETE` of the Streamable HTTP transport. CORS and origin checks follow LW-NFR-SEC-006. stdio: `mess-arch mcp --workspace <dir>` starts a process on the same code, with the workspace directory as its only data root (LW-FR-AGT-007).
- The SDK handles initialization, so a call before `initialize` fails at protocol level (AC-2). The client name and version from `initialize` go into provenance.

### Tools

Names: `canvas_snapshot` and `canvas_act` (default chosen for review; see Open Questions 1). The `canvas_` prefix keeps the names unique if several MCP servers are federated behind a gateway with unprefixed tool names, which MCP Apps need in `lw-chg-006`.

`canvas_snapshot` input: `modelId`, optional `viewId` (default view otherwise), `include` (any of `elements`, `relations`, `layout`, `catalog`). Output (structured content, schema in `schemas/mcp/canvas-snapshot.json`):

```json
{
  "modelId": "example-service",
  "viewId": "default",
  "revision": "sha256:...",
  "elements": [{ "id": "el-api", "type": "APPLICATION_COMPONENT", "name": "API", "description": "", "properties": {} }],
  "relations": [{ "id": "rel-1", "type": "SERVING", "source": "el-db", "target": "el-api" }],
  "layout": [{ "ref": "el-api", "x": 320, "y": 160, "w": 160, "h": 64 }],
  "catalog": { "elements": ["APPLICATION_COMPONENT"], "relations": ["SERVING"] },
  "operations": ["add_element", "update_element", "add_relation", "remove", "place"],
  "pendingProposals": [{ "id": "prop-...", "author": { "kind": "agent", "id": "..." }, "status": "pending" }]
}
```

- `revision` is the SHA-256 of the canonical document (the same canonicalization as a save), so equal content gives an equal revision.
- `operations` lists only what the caller's access level allows; for `read` it is empty.
- Elements the policy hides (LW-FR-ACC-007 where available) are absent from every field, including `pendingProposals` previews.

`canvas_act` input (schema in `schemas/mcp/canvas-act.json`):

```json
{
  "modelId": "example-service",
  "viewId": "default",
  "baseRevision": "sha256:...",
  "reason": "Add a cache between the API and the database",
  "source": { "kind": "agent" },
  "operations": [
    { "op": "add_element", "tempId": "t1", "type": "SYSTEM_SOFTWARE", "name": "Cache",
      "confidence": 0.8,
      "evidence": [{ "kind": "trace", "ref": "trace/example", "observedAt": "2026-12-05T10:00:00Z", "note": "API calls the cache before the database" }] },
    { "op": "add_relation", "tempId": "t2", "type": "SERVING", "source": "t1", "target": "el-api" },
    { "op": "place", "ref": "t1", "x": 480, "y": 200 },
    { "op": "update_element", "ref": "el-db", "set": { "description": "Primary store" } },
    { "op": "remove", "ref": "rel-12" }
  ]
}
```

- `source.kind`: `agent`, `collector`, `import` or `human`. `evidence[].kind`: `trace`, `k8s-event`, `sso-client`, `repo-file`, `requirement`, `manual` (an open list; unknown kinds are stored as text).
- `confidence` is a number from 0 to 1; required when `source.kind` is `collector`.
- `tempId` names an object created by an operation so that later operations of the same call can refer to it.
- Output: `proposalId`, `status` (`pending`), `results` (one entry per operation: `ok` and the created id, or `error`), `preview` (the model after the proposal, passing the schema) and `conflicts`.
- Atomic validation: if any operation fails, no proposal is created and `results` lists every failing index. This is the default (Open Questions 4).

### Provenance

The server stores, per proposal: principal (kind and id from the AuthProvider), client name and version from `initialize`, transport, creation time, `source.kind`, `reason`, and per operation the evidence and confidence. The caller cannot set principal, client or time (AC-7). All caller-supplied text (reason, evidence notes, names) is data: it is shown as plain text and never interpreted (LW-NFR-SEC-004, TH-14).

### Principal kind for MCP callers

Over MCP the caller is an `agent` principal (LW-FR-ACC-008) unless the AuthProvider authenticated it as another kind. In `no-auth` mode the local principal is a `human` with full access today; an MCP caller in that mode must not be that principal, otherwise an agent could accept its own proposal. Decision: in every mode, an MCP session without an authenticated principal gets kind `agent` and the id from the client name. Accepting stays in the editor session of a person (AC-12). See Open Questions 8.

### Access levels

`read` (`canvas_snapshot`, `read_model`, `validate_archjson`) and `edit` (also `canvas_act`, `write_model`). Both are PolicyEngine decisions through the existing `authorize` seam with actions `read` and `write` on a resource `{ kind: "mcp", tool }`. `tools/list` is built per principal: without `edit`, `canvas_act` is absent. A direct call that bypasses the list gets the same denial as a canvas write (AC-6). No MCP-specific permission store.

### Proposal storage

Proposals are files, as comments are (LW-FR-REV-001): `<archjson dir>/.proposals/<modelId>/<proposalId>.json`, written atomically (write to a temporary file, then rename). The file holds the operations, provenance, base revision, status and, once decided, who decided and when. They survive restarts, are visible to git if the operator versions the directory, and are never read as models. The in-memory `Map` is removed. The open proposal limit (default 20 per principal) counts `pending` files by principal; it is a deployment parameter named in `docs/deployment.md` (Open Questions 3 for the storage choice).

### Lifecycle and apply path

`pending`, then `accepted` (all operations), `partially-accepted` (selected operations), `rejected`, or `stale`. A proposal is `stale` when its `baseRevision` differs from the current revision of the model; a stale proposal cannot be accepted (AC-13) and the author sends a new `canvas_act`.

Accepting applies the selected operations to the live document through the same path as REV-002 (Yjs transaction for an open room, then the normal save), after re-validating against the schema and catalog. Partial accept: the reviewer selects operations; an operation that refers to a `tempId` of an unselected operation is disabled with a reason (AC-10). The audit log records both subjects: who proposed (agent and client) and which `human` accepted (LW-FR-AUD-002).

### Old tools

`read_model`, `validate_archjson` and `write_model` stay as aliases for one release, marked deprecated in their descriptions. `write_model` now creates a proposal through the same store (a whole-document operation `replace_model`, recorded as such, which the review panel shows as a full diff). Repository evidence: the three names are used only by the handler and its tests; the README and deployment docs do not mention `/mcp`, so no documented external client depends on them. Removal in this change would also be safe (Open Questions 2).

### Review panel

A list of proposals for the open model, with a detail view: author, client, reason, evidence rows, confidence, per-operation checkboxes, a diff drawn on the canvas as ghost elements (the draft banner already has a "changes only" ghost underlay for agent proposals, `client/draft-banner.ts`, and is reused where it fits), and the buttons Accept selected, Accept all and Reject. Strings go in all three locale catalogs; colours come from tokens (`ui-checklist.md`). The frame is LW-UI-022, which does not exist yet (see Figma).

### Threat model

New rows TH-13 and TH-14 in `non-functional/sec.md` (requirements PR) cover queue flooding and instructions hidden in proposal text. Existing rows TH-2, TH-7 and TH-12 are covered by the policy seam, proposals-only writes and agent-kind principals.

### Verification

- AC-1 to AC-8: tests with the SDK client against both transports (stdio through a spawned `mess-arch mcp`, HTTP against a server on a temporary port and temporary directory). Titles carry `[lw-chg-004-mcp-canvas-snapshot-act/AC-n]`.
- AC-9 to AC-13: Playwright e2e at three viewports used by the other panels, with a proposal created through the SDK client before the page opens.
- The schemas in `schemas/mcp/` are validated by a test that runs the fixture outputs against them.
- Review stand: `bun run preview` prints the `/mcp` address and the stdio command; the pull request lists them under "Extra setup". The maintainer can connect MCP Inspector or any MCP client.

## Risks / Trade-offs

- The hand-written `/mcp` handler is replaced. Aliases keep the three old tool names for one release; the response shape of `write_model` changes (proposal id plus preview) and is noted in the pull request.
- Streamable HTTP in the SDK uses `GET` and `DELETE` on `/mcp` besides `POST`. The route table in `main.ts` and the audit hook must cover all three; the CORS rules (LW-NFR-SEC-006) apply to each.
- The repository root depends on `zod` ^3.24.3 (installed 3.25.76). On npm, `@modelcontextprotocol/server` 2.4.0 (checked 2026-12-05) lists `zod` ^4.2.0 as its own dependency, so two `zod` majors would sit side by side; the legacy `@modelcontextprotocol/sdk` 1.32.2 accepts `zod` 3.25 or 4. Which package supports revision 2026-07-28 and whether two copies of `zod` are acceptable are checked at installation (Open Questions 13).
- Partial accept can leave a dangling reference. The rule "an operation that refers to an unselected `tempId` cannot be selected" plus re-validation before apply prevents it; both are tested (AC-10).
- Many small proposals can bury a harmful one (TH-13). The limit, the diff view and plain-text display reduce it; a later change may group collector observations.
- Proposal files can grow. Decided proposals older than a retention parameter can be deleted by the operator; automatic cleanup is not part of this change.
- Effort is larger than lw-chg-003. The split into 004a and 004b is the fallback.
- The review panel has no Figma frame yet. Implementation of tasks 6 and 7 waits for LW-UI-022; tasks 1 to 5 and 8 do not.

## Figma

- LW-UI-022 Proposal review panel: no frame yet. The entry in `docs/design/index.yaml` is `exploring` with no node. The design starts in Figma only after the maintainer approves a Figma write in the linked-workspace file, and "Ready for dev" is set by the maintainer after an explicit yes for that frame. Reference frames for look and feel: LW-UI-004 Multi-edit and single inspector (implemented) for the dock layout and the draft banner frames already on `main`.

## Requirements

- LW-FR-AGT-005 (Must, v0.2): MCP write creates a proposal; completed by this change (coverage moves from partial to present when it ships)
- LW-FR-AGT-010 (Must, v0.2): MCP on the official SDK, over Streamable HTTP and stdio
- LW-FR-AGT-011 (Must, v0.2): `canvas_snapshot` returns one view
- LW-FR-AGT-012 (Must, v0.2): `canvas_act` validates operations and creates one proposal
- LW-FR-AGT-013 (Must, v0.2): provenance of a proposal
- LW-FR-AGT-014 (Should, v0.2): limit of open proposals per principal
- LW-FR-ACC-009 (Must, v0.2): MCP access levels `read` and `edit`
- LW-FR-REV-005 (Must, v0.2): review of MCP proposals, partial accept
- LW-FR-REV-006 (Should, v0.2): stale proposals

The rows are in the open pull request mess-systems/requirements#<number> (draft status) and appear on main when it is merged. Threat rows TH-13 and TH-14 are in the same pull request.

## Open Questions

Defaults below were chosen by the author from the direction agreed on 2026-12-05 and are written into the decisions above. The maintainer can change any of them in review; each change is a small edit to this file before approval.

1. **Tool names.** Default: `canvas_snapshot` and `canvas_act`. Alternative: `snapshot` and `act` as in `tui/agent`. The prefix avoids clashes behind a gateway that exposes unprefixed names.
2. **Old tools.** Default: keep `read_model`, `validate_archjson`, `write_model` as deprecated aliases for one release. Alternative: remove them now; the repository shows no documented user.
3. **Where proposals live.** Default: files under `.proposals/` next to the models. Alternatives: session cache only (lost on restart), or a database.
4. **Partial accept and error semantics.** Default: partial accept is included in this change; `canvas_act` is all or nothing for validation errors. Alternative: move partial accept to 004b.
5. **Priorities and phases.** Default: core MCP Must v0.2, limit and stale Should v0.2, as in the requirements rows.
6. **Collector as a principal kind.** Default: a collector is an `agent` principal with `source.kind = "collector"`. Alternative: a fourth kind `collector` in LW-FR-ACC-008.
7. **Snapshot size.** The requirement does not say how large a view may be. Default: no limit in this change. A limit and paging for large views need a decision (a later change).
8. **Principal kind in `no-auth` mode.** Default: MCP sessions without an authenticated principal are `agent` principals, never the local `human`. The text of LW-FR-ACC-001 says the local principal has full access; whether an `agent` principal in `no-auth` mode gets `edit` by default is not stated. Default: yes, `edit`, so that a local agent works with no setup, while accepting stays with the person.
9. **Proposal retention.** How long decided proposals are kept is not stated. Default: kept until the operator deletes them.
10. **Evidence kinds.** The list in `design.md` is open. Whether it becomes a closed enum waits for the first collector change.
11. **Diff on the canvas.** Whether the review panel draws ghost elements on the main canvas or only lists the diff is for LW-UI-022.
12. **Fate of `packages/arch-agent`.** Not part of this change. Freeze, deprecate or remove is a separate decision after `lw-chg-005`.
13. **Which SDK package and `zod` major.** The repository uses `zod` 3. `@modelcontextprotocol/server` 2.x brings `zod` 4 as its own dependency; `@modelcontextprotocol/sdk` 1.x works with `zod` 3.25. Not verified: which of them implements revision 2026-07-28 and Streamable HTTP as this design uses it. The implementing agent checks both against the SDK documentation and records the choice in `DECISIONS-NIGHT.md`; the maintainer confirms in the pull request.
