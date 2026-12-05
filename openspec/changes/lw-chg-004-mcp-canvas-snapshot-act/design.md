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

- The server uses the official MCP TypeScript SDK (the `@modelcontextprotocol/server` 2.x line or the 1.x `@modelcontextprotocol/sdk` package, see Open Questions 5) and its Streamable HTTP and stdio transports. The version is pinned through the `add-dependency` skill and a `DECISIONS-NIGHT.md` entry; `bun.lock` stays on the public registry.
- HTTP: `/mcp` in the existing workspace process, with the SDK handling `POST`, `GET` and `DELETE` of the Streamable HTTP transport. CORS and origin checks follow LW-NFR-SEC-006. stdio: `mess-arch mcp --workspace <dir>` starts a process on the same code, with the workspace directory as its only data root (LW-FR-AGT-007).
- The SDK handles initialization, so a call before `initialize` fails at protocol level (AC-2). The client name and version from `initialize` go into provenance.

### Tools

Names: `canvas_snapshot` and `canvas_act` (maintainer decision of 2026-12-05). The `canvas_` prefix keeps the names unique if several MCP servers are federated behind a gateway with unprefixed tool names, which MCP Apps need in `lw-chg-006`.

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
- Atomic validation: if any operation fails, no proposal is created and `results` lists every failing index.

### Provenance

The server stores, per proposal: principal (kind and id from the AuthProvider), client name and version from `initialize`, transport, creation time, `source.kind`, `reason`, and per operation the evidence and confidence. The caller cannot set principal, client or time (AC-7). All caller-supplied text (reason, evidence notes, names) is data: it is shown as plain text and never interpreted (LW-NFR-SEC-004, TH-14).

### Principal kind for MCP callers

Over MCP the caller is an `agent` principal (LW-FR-ACC-008) unless the AuthProvider authenticated it as another kind. In `no-auth` mode the local principal is a `human` with full access today; an MCP caller in that mode must not be that principal, otherwise an agent could accept its own proposal. Decision: in every mode, an MCP session without an authenticated principal gets kind `agent` and the id from the client name. Accepting stays in the editor session of a person (AC-12).

### Access levels

`read` (`canvas_snapshot`, `read_model`, `validate_archjson`) and `edit` (also `canvas_act`, `write_model`). Both are PolicyEngine decisions through the existing `authorize` seam with actions `read` and `write` on a resource `{ kind: "mcp", tool }`. `tools/list` is built per principal: without `edit`, `canvas_act` is absent. A direct call that bypasses the list gets the same denial as a canvas write (AC-6). No MCP-specific permission store.

### Proposal storage

Proposals are files, as comments are (LW-FR-REV-001): `<archjson dir>/.proposals/<modelId>/<proposalId>.json`, written atomically (write to a temporary file, then rename). The file holds the operations, provenance, base revision, status and, once decided, who decided and when. They survive restarts, are visible in git, and are never read as models. The in-memory `Map` is removed. The open proposal limit (default 20 per principal) counts `pending` files by principal; it is a deployment parameter named in `docs/deployment.md`.

### Lifecycle and apply path

`pending`, then `accepted` (all operations), `rejected`, or `stale`. The state `partially-accepted` belongs to the follow-up change `lw-chg-009-proposal-partial-accept` and is not introduced here. A proposal is `stale` when its `baseRevision` differs from the current revision of the model; a stale proposal cannot be accepted (AC-13) and the author sends a new `canvas_act`.

Accepting applies every operation of the proposal to the live document through the same path as REV-002 (Yjs transaction for an open room, then the normal save), after re-validating against the schema and catalog (AC-14). The audit log records both subjects: who proposed (agent and client) and which `human` accepted (LW-FR-AUD-002).

### Old tools

`read_model`, `validate_archjson` and `write_model` are removed in this change. No aliases. Tests and docs that named them are rewritten for `canvas_snapshot` and `canvas_act`. A call to a removed name is an unknown-tool error.

### Review panel

A list of proposals for the open model, with a detail view: author, client, reason, evidence rows, confidence, a diff (the draft banner already has a "changes only" ghost underlay for agent proposals, `client/draft-banner.ts`, and is reused where it fits), and the buttons Accept all and Reject. Strings go in all three locale catalogs; colours come from tokens (`ui-checklist.md`). The frame is LW-UI-022, which does not exist yet (see Figma). Per-operation checkboxes belong to `lw-chg-009-proposal-partial-accept`; the frame may leave room for them, but this change does not implement them.

### Threat model

New rows TH-13 and TH-14 in `non-functional/sec.md` (requirements PR) cover queue flooding and instructions hidden in proposal text. Existing rows TH-2, TH-7 and TH-12 are covered by the policy seam, proposals-only writes and agent-kind principals.

### Verification

- AC-1 to AC-8: tests with the SDK client against both transports (stdio through a spawned `mess-arch mcp`, HTTP against a server on a temporary port and temporary directory). Titles carry `[lw-chg-004-mcp-canvas-snapshot-act/AC-n]`.
- AC-9, AC-11, AC-12, AC-13 and AC-14: Playwright e2e at three viewports used by the other panels, with a proposal created through the SDK client before the page opens. AC-10 is not used in this change.
- The schemas in `schemas/mcp/` are validated by a test that runs the fixture outputs against them.
- Review stand: `bun run preview` prints the `/mcp` address and the stdio command; the pull request lists them under "Extra setup". The maintainer can connect MCP Inspector or any MCP client.

## Risks / Trade-offs

- The hand-written `/mcp` handler is replaced, and the three old tool names are removed. Callers that still use those names must switch to `canvas_snapshot` and `canvas_act`. The README documents the new tools only.
- Streamable HTTP in the SDK uses `GET` and `DELETE` on `/mcp` besides `POST`. The route table in `main.ts` and the audit hook must cover all three; the CORS rules (LW-NFR-SEC-006) apply to each.
- The repository root depends on `zod` ^3.24.3 (installed 3.25.76). On npm, `@modelcontextprotocol/server` 2.4.0 (checked 2026-12-05) lists `zod` ^4.2.0 as its own dependency, so two `zod` majors would sit side by side; the 1.x `@modelcontextprotocol/sdk` package 1.32.2 accepts `zod` 3.25 or 4. Which package supports revision 2026-07-28 and whether two copies of `zod` are acceptable are checked at installation (Open Questions 5).
- Many small proposals can bury a harmful one (TH-13). The limit, the diff view and plain-text display reduce it; a later change may group collector observations.
- Proposal files can grow. Decided proposals older than a retention parameter can be deleted by the operator; automatic cleanup is not part of this change.
- Partial accept is a follow-up (`lw-chg-009-proposal-partial-accept`), which keeps this change smaller.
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
- LW-FR-REV-005 (Must, v0.2): review of MCP proposals, accept all or reject
- LW-FR-REV-006 (Should, v0.2): stale proposals

The rows of this change are on `main` of mess-systems/requirements (pull request #7). The split of LW-FR-REV-005 (accept all or reject) and LW-FR-REV-007 (partial accept, for `lw-chg-009`) is in the accompanying requirements pull request. Threat rows TH-13 and TH-14 are already on `main`.

The maintainer settled the former open questions on 2026-12-05: tool names `canvas_snapshot` and `canvas_act`; the old tools `read_model`, `validate_archjson` and `write_model` are removed with no aliases; proposals are files under `.proposals/` next to the model, visible in git; partial accept moves to `lw-chg-009-proposal-partial-accept`; priorities stay as in the requirement rows; a collector is an `agent` principal with `source.kind = "collector"`; MCP sessions without an authenticated principal are `agent` principals with `edit`, and only a person accepts; `packages/arch-agent` is deleted in `lw-chg-005` with no leftover copy (no legacy in code or docs).

## Open Questions

These remain for implementation or a later change. They do not block approval.

1. **Snapshot size.** The requirement does not say how large a view may be. No limit in this change. A limit and paging for large views need a later decision.
2. **Proposal retention.** Decided proposals are kept until the operator deletes them. Automatic cleanup is not part of this change.
3. **Evidence kinds.** The list in this file is open. Whether it becomes a closed enum waits for the first collector change.
4. **Diff on the canvas.** Whether the review panel draws ghost elements on the main canvas or only lists the diff is for LW-UI-022.
5. **Which SDK package and `zod` major.** The repository uses `zod` 3. `@modelcontextprotocol/server` 2.x brings `zod` 4 as its own dependency; `@modelcontextprotocol/sdk` 1.x works with `zod` 3.25. Not verified: which of them implements revision 2026-07-28 and Streamable HTTP as this design uses it. The implementing agent checks both against the SDK documentation and records the choice in `DECISIONS-NIGHT.md`; the maintainer confirms in the implementation pull request.
