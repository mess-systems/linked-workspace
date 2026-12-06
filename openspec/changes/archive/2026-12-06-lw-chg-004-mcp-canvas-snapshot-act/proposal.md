# Proposal

## Why

External agents (JetBrains AIR, Codex, opencode, pi and others) should edit a diagram through a standard protocol instead of a built-in agent. The workspace already has a small hand-written MCP handler at `/mcp` (`read_model`, `validate_archjson`, `write_model`), but it does not follow the MCP initialization handshake, has no stdio transport, returns a whole model instead of a view, accepts a whole replacement document as a "proposal", keeps proposals only in process memory, records no provenance, and has no screen where a person reviews what an agent proposed. LW-FR-AGT-005 is therefore only partly met, and the requirements LW-FR-AGT-010 to LW-FR-AGT-014, LW-FR-ACC-009, LW-FR-REV-005 and LW-FR-REV-006 describe what is missing.

The pattern comes from `tui/agent` in vercel-labs/tui: one tool shows what exists and what may be done (`snapshot`), one tool runs steps and returns the changes (`act`). Here `act` never applies anything: it creates a proposal that a person accepts. The proposal carries its source, evidence and confidence, so the same entry point can later serve collectors that propose as-is architecture from traces and events.

## What Changes

- The MCP server is rebuilt on the official MCP TypeScript SDK, following MCP specification revision 2026-07-28. Transports: Streamable HTTP at `/mcp` and stdio through a new command `mess-arch mcp --workspace <dir>`.
- Two canvas tools, `canvas_snapshot` and `canvas_act`. `canvas_snapshot` returns one view with its revision, the catalog types and the operations the caller may use. `canvas_act` takes a list of operations (add, update, remove, relate, place) against a base revision, validates them, and creates one proposal with a preview. It never changes a model file or the canvas.
- Provenance on every proposal: authenticated principal, MCP client name and version, source kind (`agent`, `collector`, `import`, `human`), reason, per-operation evidence and confidence. A `collector` source requires a confidence.
- Two access levels, `read` and `edit`, taken from the existing PolicyEngine. A principal without `edit` does not see `canvas_act`.
- Proposals are stored as files in the workspace data directory next to the model, so they survive a restart and can be versioned. At most 20 open proposals per principal (deployment parameter).
- A proposal review panel in the editor: author, client, reason, evidence, confidence and a diff; accept all or reject; a stale mark when the model moved on. Partial accept is a follow-up change (`lw-chg-009-proposal-partial-accept`).
- Proposals are files under `.proposals/<modelId>/`, next to the model, visible in git.
- The existing tools `read_model`, `validate_archjson` and `write_model` are removed. No aliases are kept.

Out of scope: partial accept of a proposal (`lw-chg-009-proposal-partial-accept`); the MCP App (`ui://` view, change `lw-chg-005`, which also deletes `packages/arch-agent`); the agentgateway contour (`lw-chg-006`); requirement traceability nodes (`lw-chg-007`); delivery status nodes; collectors themselves; the terminal node; Agent Client Protocol; changes to `packages/arch-agent` in this change.

Estimate: about 3 days for one developer.

## Capabilities

### New Capabilities

- `mcp-canvas-server`: how an external agent connects over MCP, reads a view, and proposes operations, with provenance, access levels and an open proposal limit.
- `proposal-review`: how a person sees, accepts or rejects a proposal that arrived over MCP.

### Modified Capabilities

## Impact

- Server: `apps/workspace/src/workspace/mcp.ts` (rebuilt), `apps/workspace/src/main.ts` (route `/mcp`, proposal endpoints, audit), new proposal store beside `comments.ts` under `apps/workspace/src/workspace/`.
- CLI: `packages/arch-cli` (command `mcp`).
- Access: `packages/arch-access` (access levels as policy actions, principal kind for MCP callers).
- Client: `apps/workspace/src/client` (proposal list and review panel, accept all, reject, stale state), i18n catalogs in three locales.
- Schemas: new `schemas/mcp/` with the input and output schemas of the two tools.
- Dependencies: the official MCP TypeScript SDK and, depending on the package line, a second major of `zod` (through the `add-dependency` skill; see `design.md`, Open Questions 5).
- Docs: `docs/adr/ADR-019-mcp-canvas-server-and-mcp-app.md`, README section on connecting an agent.
- Tests: SDK client tests for both transports, Playwright e2e for the review panel.

## Traceability

- Status: done
- Requirements: LW-FR-AGT-005, LW-FR-AGT-010, LW-FR-AGT-011, LW-FR-AGT-012, LW-FR-AGT-013, LW-FR-AGT-014, LW-FR-ACC-009, LW-FR-REV-005, LW-FR-REV-006
- Design: LW-UI-022
- Milestone: v0.2.0
- Issues: #20
- Done: implemented in PR #35 (merged). Task 9.2, the maintainer's manual run with a real MCP client, stays open as a follow-up.
