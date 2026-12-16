# lw-chg-030: the agent panel reads and proposes through MCP, reaches external MCP tools, with a reproducible demo

## Why

Ground: maintainer feedback in issue #114. The agent panel inside linked-workspace returns a
draft that Apply writes straight into the room (`replaceProjectInYDoc` in
`apps/workspace/src/client/agent.ts`); the draft is not stored as a proposal in `.proposals/`
and does not go through the Proposal review panel, while LW-FR-AGT-002 states that the agent's
result is a proposal and its apply button calls the LW-FR-REV-002 path. The panel also cannot
call external MCP servers: its tools are local file and schema helpers only.

Before / after: today a person asks the built-in agent in the panel and applies its ghost draft
directly to the room, with no stored proposal and no external tools; after this change the
panel's agent reads the diagram and proposes through the same MCP proposal path a `human`
accepts in the Proposal review panel, can call external MCP tools, and a written scenario on the
demo fixture reproduces the whole loop step by step.

Size: M (MCP client wiring, configuration and permissions, routing the panel result through the
stored-proposal path, demo scenario). It grows to L if the panel must be re-backed after
`packages/arch-agent` is deleted per ADR-019 (open question 1).

This is a proposal only. It is not implemented by this change. Only the maintainer approves or
rejects it.

**One demo, two changes.** Issue #114 asks for a demo in two directions. This proposal covers
direction 2 (the agent panel inside linked-workspace); direction 1 (linked-workspace as an MCP
App inside an agent chat client) is proposed separately as `lw-chg-029-mcp-app-demo`. They are
separate changes because they touch different surfaces and can be approved and sequenced
independently; both directions share one sample workspace and one scenario format. The
interaction point is ADR-019's deletion of `packages/arch-agent` in the MCP App change (open
question 1).

## What Changes

This change adds only this proposal. If approved, it implements direction 2 and its demo.

**What exists today (checked on `main` at `c9abbc5`):**

- The agent panel (agent dock) in `apps/workspace/public/index.html` (`#agent-panel`) with
  `apps/workspace/src/client/agent.ts`, backed by `POST /api/agent/diagram` and
  `packages/arch-agent/src/run-diagram-agent.ts`. It calls an OpenAI-compatible API configured
  with `AGENT_BASE_URL`, `AGENT_API_KEY` and `AGENT_MODEL`, and is off without them.
- The draft is shown as a ghost preview with Apply and Discard; Apply calls
  `replaceProjectInYDoc` in the browser. The draft is not stored as a proposal in `.proposals/`
  and does not go through the Proposal review panel.
- The panel's tools are local file and schema helpers
  (`packages/arch-agent/src/arch-tools.ts`: `archjson_schema_hints`, `read_text_file`,
  `validate_archjson_file`, `validate_archjson`, `write_archjson_file`, `render_diagram_png`),
  with the repository root as working directory.
- The workspace's own MCP server and proposal path exist and are accepted behaviour
  (`apps/workspace/src/workspace/mcp.ts`, `apps/workspace/src/client/proposals-ui.ts`;
  LW-FR-AGT-010 to LW-FR-AGT-013, LW-FR-REV-005 to LW-FR-REV-007).

**What is missing today:**

- External MCP tools: no MCP client is wired into the agent panel or `packages/arch-agent`;
  `@modelcontextprotocol/client` is used only in tests.
- The proposal path for panel results: "does the same" as direction 1 means a stored proposal
  that a person accepts in the review panel, not a direct write to the room.
- The built-in agent is off in demo mode (`DEMO_MODE`, `rebuildAgentService` in
  `apps/workspace/src/main.ts`), which matters if the demo is ever shown on a hosted instance.

**New behaviour if approved:**

- The panel's backend gains an MCP client and can call external MCP servers. Configuration,
  tool selection and permissions are open question 2; permissions stay with the PolicyEngine,
  no second permission store (ADR-019).
- The panel's result is stored as a proposal with provenance (LW-FR-AGT-013) and reaches the
  person through the Proposal review panel, where a `human` accepts it (LW-FR-REV-002,
  LW-FR-REV-005). The ghost preview stays as the preview of the proposal; Apply becomes the
  accept action on the stored proposal instead of a direct `replaceProjectInYDoc` write. This
  proposal argues yes: direction 2 uses the proposal path, so both directions end at the same
  human acceptance.
- A reproducible demo: a written scenario (and a script where a step can be scripted) on the
  sample workspace below, stating what the viewer sees at each step.

**Demo scenario, direction 2 (sample workspace and steps):**

Sample workspace: the same demo fixture as direction 1, `tools/fixtures/demo-workspace/`,
model "Serverless web app" (`archjson/serverless-web-app.archjson`), views `default`
("Data flow"), `api-flow` ("Orders API"), `deployment` ("Deployment"), wiki pages
`pages/index.md` and `pages/overview.md`. Everything runs locally; nothing is deployed and no
hosted instance is involved.

Setup: `bun install`, start the workspace with `DATA_DIR=tools/fixtures/demo-workspace`
(default port 8080), set `AGENT_BASE_URL`, `AGENT_API_KEY`, `AGENT_MODEL` to an
OpenAI-compatible endpoint the maintainer controls (for example `https://llm.example.com/v1`;
no provider keys or internal hostnames in the repository), and configure one external MCP
server for the demo, for example a second local process exposing a fictional lookup tool over
`example.com` data.

1. The person opens the workspace and the agent dock shows the configured state. Works today
   (LW-UI-005 to LW-UI-009 cover the dock states).
2. The person asks for a change on view `api-flow` in the panel. The agent reads the diagram
   with `canvas_snapshot` instead of local file helpers. New behaviour: the panel does not call
   MCP today; the tool itself works today (LW-FR-AGT-011).
3. The agent calls the external MCP tool to look up a fictional fact and uses it in the
   change. New behaviour: no MCP client is wired into the panel today.
4. The agent proposes with `canvas_act`; one proposal with provenance is stored, the file and
   the canvas are unchanged, and the ghost preview shows the result. The tool works today
   (LW-FR-AGT-012, LW-FR-AGT-013); storing the panel result as a proposal is new.
5. The person opens the Proposal review panel, sees author, source, evidence and the diff, and
   accepts. Works today for MCP proposals (LW-FR-REV-005 to LW-FR-REV-007); routing the panel
   result there is new.
6. The canvas and the model file update only after the acceptance. Works today via the review
   path; the panel no longer writes to the room directly.

The scenario document records, per step, the exact command or panel prompt, the expected visible
result, and whether the step works today or needs this change.

## Capabilities

### New Capabilities

None at this proposal-only stage. Planned after approval: `agent-mcp-tools` (the agent panel
reaching external MCP servers under configured permissions). Delta specs are written after the
maintainer approves; `.openspec.yaml` sets `skip_specs: true` because this draft carries no
specs.

### Modified Capabilities

None at this proposal-only stage. Planned after approval: `agent-writes-via-proposal` (the
panel result is stored as a proposal and accepted through the review panel, not applied
directly to the room).

## Impact

- This proposal: files under `openspec/changes/lw-chg-030-agent-panel-mcp-demo/` only, plus the
  regenerated `docs/plan/NEXT.md` that AGENTS.md requires after a Traceability edit.
- If approved: `packages/arch-agent` (MCP client, proposal output) or its successor if ADR-019's
  deletion lands first, `apps/workspace/src/client/agent.ts` (Apply becomes accept-on-proposal),
  the agent settings surface (`apps/workspace/src/workspace/agent-settings.ts`,
  `apps/workspace/src/workspace/settings-auth.ts`), `docs/agents.md`, the demo scenario
  document. New dependencies only through the `add-dependency` skill.
- Requirement gap: no requirement in `mess-systems/requirements@f605d1a` covers external MCP
  tools in the agent panel. New requirement ids must come from the maintainer before
  implementation; this change creates no requirements. `coverage.md` there is dated 2026-11-29
  and predates the MCP work.
- Deduplication: no open change, archived change, open issue or remote branch covers external
  MCP tools in the agent panel or routing the panel draft through the proposal path.

## Traceability

- Status: proposed
- Requirements: LW-FR-AGT-002, LW-FR-AGT-005, LW-FR-AGT-010, LW-FR-AGT-011, LW-FR-AGT-012, LW-FR-AGT-013, LW-FR-REV-002, LW-FR-REV-005, LW-FR-REV-006, LW-FR-REV-007
- Design: LW-UI-005, LW-UI-006, LW-UI-007, LW-UI-008, LW-UI-009, LW-UI-010, LW-UI-022 (no design exists for external-tool configuration in the dock, a gap for the maintainer)
- Milestone: none
- Issues: #114

## Open Questions

1. ADR-019 deletes `packages/arch-agent` in the MCP App change (`lw-chg-029-mcp-app-demo`),
   which this direction builds on. Whether this change lands first and re-backs the panel
   afterwards, the panel is re-backed on an external agent as part of this change, or ADR-019
   is revised; the maintainer decides. The size grows to L in the re-backing case.
2. External MCP tools: where the server list is configured (environment, the agent settings
   file, or the Settings Agent tab LW-UI-010), which servers and tools are allowed, how
   permissions are decided by the PolicyEngine, and whether tool results may enter a proposal's
   evidence (LW-FR-AGT-013).
3. Whether the panel keeps its local file and schema helpers alongside MCP tools, or moves to
   `canvas_snapshot` / `canvas_act` only, as ADR-019 removed the old hand-written tool names.
4. The provenance of a panel proposal: principal kind and client name when the proposer is the
   built-in panel agent rather than an external MCP client (LW-FR-AGT-013).
5. Requirement ids for external MCP tools in the panel do not exist yet; which new LW-FR ids
   the maintainer adds, and whether the dock needs a new Figma frame for tool configuration.
6. Demo mode: `DEMO_MODE=1` keeps the built-in agent off, so this scenario runs locally only;
   whether a hosted variant is ever wanted is out of scope here (public demo: lw-chg-019).