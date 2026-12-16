# lw-chg-029: linked-workspace as an MCP App inside an agent chat client, with a reproducible demo

## Why

Ground: maintainer feedback in issue #114. [ADR-019](../../../docs/adr/ADR-019-mcp-canvas-server-and-mcp-app.md)
decided that the MCP server also serves the canvas as an MCP App (`ui://` resource,
`io.modelcontextprotocol/ui` extension) as the next change after `lw-chg-004`, planned there as
`lw-chg-005`; that change was never created, and host support for MCP Apps is not verified.
Today an external agent can read and propose over MCP, but the person must leave the chat client
and accept in the editor's Proposal review panel in a separate browser window.

Before / after: today a person watches an agent read the diagram with `canvas_snapshot` and
propose with `canvas_act`, then switches to the editor window to accept the proposal; after this
change the workspace opens as an embedded window inside the MCP-Apps-capable chat client, the
person accepts the proposal without leaving that window, and a written scenario on the demo
fixture reproduces the whole loop step by step.

Size: L (server extension plus a self-contained embedded view, an acceptance path inside the
embedded window, host verification, and the demo scenario).

This is a proposal only. It is not implemented by this change. Only the maintainer approves or
rejects it.

**One demo, two changes.** Issue #114 asks for a demo in two directions. This proposal covers
direction 1 (linked-workspace through an MCP app); direction 2 (the agent panel inside
linked-workspace reaching external MCP tools and the proposal path) is proposed separately as
`lw-chg-030-agent-panel-mcp-demo`. They are separate changes because they touch different
surfaces (the MCP server and an embedded view versus the agent panel and its backend), can be
approved and sequenced independently, and interact through one open question: ADR-019 says the
MCP App change deletes `packages/arch-agent`, which direction 2 uses today. Both directions share
one sample workspace and one scenario format, so the demo stays a single reproducible story.

## What Changes

This change adds only this proposal. If approved, it implements direction 1 and its demo.

**What exists today (checked on `main` at `c9abbc5`):**

- The MCP server on the official SDK: Streamable HTTP at `/mcp`
  (`apps/workspace/src/main.ts`, the `/mcp` branch) and stdio through `mess-arch mcp`
  (`packages/arch-cli/src/commands/mcp.ts`). Tools: `canvas_snapshot`, `canvas_act` (creates one
  proposal, never changes the file or the canvas; optional `dryRun`), lifecycle tools,
  `render_png`, `describe_type`, `model_create`, `canvas_import`
  (`apps/workspace/src/workspace/mcp.ts`, `schemas/mcp/`, `docs/agents.md`).
- MCP proposals appear in the Proposal review panel, where a `human` accepts or rejects them
  (`apps/workspace/src/client/proposals-ui.ts`; LW-FR-REV-005 to LW-FR-REV-007).
- [ADR-005](../../../docs/adr/ADR-005-ai-model-policy.md): an MCP client proposes, a person
  applies.

**What is missing today:**

- The MCP App itself. `createCanvasMcpServer` declares `capabilities: { tools: {} }` only
  (`apps/workspace/src/workspace/mcp.ts`); there is no `ui://` resource and no
  `io.modelcontextprotocol/ui` extension. No `lw-chg-005` directory exists under
  `openspec/changes/` or `openspec/changes/archive/`, and no issue covers it.
- Acceptance inside an embedded window: today a person accepts in the editor's review panel,
  not in a view inside the chat client.
- A verified host client: ADR-019 names a first host to try and notes that host support for MCP
  Apps is not verified.
- `packages/arch-agent` still exists; ADR-019 says the MCP App change deletes it (see open
  question 4 and `lw-chg-030-agent-panel-mcp-demo`).

**New behaviour if approved:**

- The server declares the `io.modelcontextprotocol/ui` extension and serves the canvas view as
  a `ui://` resource with MIME type `text/html;profile=mcp-app`, per ADR-019: self-contained
  view, read-only by default, edits through `canvas_act`, no extra `resourceDomains`, sandboxed
  iframe on a separate origin with a CSP built from declared domains.
- The embedded view lets a person accept or reject a proposal without leaving the chat client,
  and that stays a `human` action under LW-FR-REV-005 (how: open question 3).
- One host client is chosen and verified for the demo; the e2e confirmation runs inside the
  ext-apps `basic-host`, as ADR-019's Confirmation section states.
- A reproducible demo: a written scenario (and a script where a step can be scripted) on the
  sample workspace below, stating what the viewer sees at each step.
- **BREAKING** (if ADR-019 is kept as written): `packages/arch-agent` is deleted in this change;
  sequencing with `lw-chg-030-agent-panel-mcp-demo` is open question 4.

**Demo scenario, direction 1 (sample workspace and steps):**

Sample workspace: the demo fixture `tools/fixtures/demo-workspace/`, model "Serverless web app"
(`archjson/serverless-web-app.archjson`), views `default` ("Data flow"), `api-flow`
("Orders API"), `deployment` ("Deployment"), wiki pages `pages/index.md` and `pages/overview.md`.
Everything runs locally; nothing is deployed and no hosted instance is involved.

Setup: `bun install`, then start the workspace with `DATA_DIR=tools/fixtures/demo-workspace`
(default port 8080), and point the chosen MCP-Apps-capable host at the local `/mcp` endpoint.

1. The person opens the host client and connects to the workspace MCP server. The tool list
   appears. Works today (LW-FR-AGT-010).
2. The agent calls `canvas_snapshot` on view `default` and describes the diagram in chat.
   Works today (LW-FR-AGT-011).
3. The workspace canvas opens as an embedded window in the host. New behaviour: the `ui://`
   resource and the extension do not exist today.
4. The person asks for a change (for example, add one element and one relation on view
   `api-flow`). The agent calls `canvas_act`; the tool validates the operations and creates one
   proposal; the file and the canvas are unchanged. Works today (LW-FR-AGT-012, LW-FR-AGT-013).
5. The proposal with its diff, source and evidence appears, and the person accepts it inside
   the embedded window. New behaviour: today acceptance happens in the editor's Proposal review
   panel (that path works today, LW-FR-REV-005 to LW-FR-REV-007); acceptance inside the embedded
   view is what this change adds.
6. The canvas and the model file update only after the acceptance, and the embedded view shows
   the new revision. The apply path works today; showing it in the embedded view is new.

The scenario document records, per step, the exact command or chat prompt, the expected visible
result, and whether the step works today or needs this change.

## Capabilities

### New Capabilities

None at this proposal-only stage. Planned after approval: `mcp-app-view` (the embedded canvas
view and acceptance inside it). Delta specs are written after the maintainer approves;
`.openspec.yaml` sets `skip_specs: true` because this draft carries no specs.

### Modified Capabilities

None at this proposal-only stage. Planned after approval: `mcp-canvas-server` (extension
declaration and `ui://` resource) and `proposal-review` (acceptance from the embedded view).

## Impact

- This proposal: files under `openspec/changes/lw-chg-029-mcp-app-demo/` only, plus the
  regenerated `docs/plan/NEXT.md` that AGENTS.md requires after a Traceability edit.
- If approved: `apps/workspace/src/workspace/mcp.ts` (extension, resource), a new self-contained
  view module, the acceptance path reachable from the embedded view, `docs/agents.md`, the demo
  scenario document, e2e inside the ext-apps `basic-host`; deletion of `packages/arch-agent`
  per ADR-019 (sequencing open). New dependencies only through the `add-dependency` skill.
- Requirement gap: no requirement in `mess-systems/requirements@f605d1a` covers an MCP App view
  or acceptance inside an embedded window. New requirement ids must come from the maintainer
  before implementation; this change creates no requirements. `coverage.md` there is dated
  2026-11-29 and predates the MCP work.
- Deduplication: no open change, archived change, open issue or remote branch covers the MCP
  App; `lw-chg-005` exists only as a planned id in ADR-019 and in the out-of-scope notes of
  `lw-chg-004`.

## Traceability

- Status: proposed
- Requirements: LW-FR-AGT-002, LW-FR-AGT-005, LW-FR-AGT-010, LW-FR-AGT-011, LW-FR-AGT-012, LW-FR-AGT-013, LW-FR-REV-002, LW-FR-REV-005, LW-FR-REV-006, LW-FR-REV-007
- Design: LW-UI-022 (Proposal review panel; no design exists for the embedded MCP App view, a gap for the maintainer)
- Milestone: none
- Issues: #114

## Open Questions

1. Change id: reuse the planned `lw-chg-005` from ADR-019, or keep the next free number 029
   taken here. This draft takes 029 because the 005 to 008 ids were placeholders in a sequence
   that was never created and the numbering has moved on; if the maintainer prefers 005, the
   ADR-019 and `lw-chg-004` references stay valid and this directory is renamed before approval.
2. Host client: ADR-019 names a first host to try and notes its MCP Apps support is not
   verified. Which host is used for the recorded demo, and what is the fallback if no available
   host renders the view (the ext-apps `basic-host` remains the e2e harness either way).
3. Acceptance inside the embedded window: how a `human` principal is authenticated inside the
   sandboxed iframe on a separate origin; whether the embedded view offers accept and reject
   directly or deep-links into the editor's review panel; how the action stays `human` under
   LW-FR-REV-005 and the stale-proposal rule LW-FR-REV-006.
4. ADR-019 deletes `packages/arch-agent` in the MCP App change, but direction 2
   (`lw-chg-030-agent-panel-mcp-demo`) uses it today. Sequence 030 before the deletion, move the
   deletion, or revise ADR-019; the maintainer decides.
5. Requirement ids for the MCP App view and embedded acceptance do not exist yet; which new
   LW-FR ids the maintainer adds, and whether a Figma frame (a new LW-UI id) is commissioned
   for the embedded view.
6. Demo mode: `DEMO_MODE=1` keeps the built-in agent off (`apps/workspace/src/main.ts`,
   `rebuildAgentService`), and the public demo (lw-chg-019) is a separate change. This demo runs
   locally only; whether a hosted variant is ever wanted is out of scope here.