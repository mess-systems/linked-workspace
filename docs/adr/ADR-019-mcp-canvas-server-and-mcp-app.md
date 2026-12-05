---
status: "accepted"
date: 2026-12-05
decision-makers: maintainer
consulted: research agent
informed: contributors and coding agents
---

# ADR-019. MCP canvas server and MCP App

## Context and Problem Statement

External coding and operations agents (JetBrains AIR, Codex, opencode, pi and others) should read and edit a linked-workspace diagram without a built-in agent. [ADR-005](ADR-005-ai-model-policy.md) already says that an MCP client proposes and a person applies; [ADR-011](ADR-011-config-and-ai-gateway.md) routes LLM and MCP traffic through agentgateway in the compose contour. The workspace has a small hand-written MCP handler (LW-FR-AGT-005, partly met). Two questions remain: which tools external agents use and how their edits reach a person, and whether the same server can also render the canvas inside an agent host. Requirements: LW-FR-AGT-010 to LW-FR-AGT-014, LW-FR-ACC-009, LW-FR-REV-005, LW-FR-REV-006. OpenSpec change: `lw-chg-004-mcp-canvas-snapshot-act`; the MCP App follows in `lw-chg-005`.

## Decision Drivers

* An agent must work through a standard protocol; no client-specific code.
* A person decides every change (LW-FR-AGT-002, LW-FR-REV-002); the policy seam is the only permission store (LW-FR-ACC-006).
* A later collector of as-is architecture (traces, cluster events, SSO clients) must be able to use the same entry point with a source and a confidence.
* The same server should be able to show the canvas inside a host that supports MCP Apps, without a second implementation of the model API.
* No new service; the canvas stays a canvas.

## Considered Options

* Keep the hand-written JSON-RPC handler and add tools.
* A built-in agent only (the `arch-agent` package).
* An MCP server on the official SDK with two canvas tools, `snapshot` and `act` in the pattern of `tui/agent`, where `act` creates a proposal; later the same server declares the MCP Apps extension and serves a `ui://` view.
* Agent Client Protocol for editor-hosted agents.

## Decision Outcome

Chosen option: "An MCP server on the official SDK with two canvas tools, `snapshot` and `act` in the pattern of `tui/agent`, where `act` creates a proposal; later the same server declares the MCP Apps extension and serves a `ui://` view", because it uses a standard that agents already speak, keeps the person in the loop through the existing apply path, and gives one entry point for agents, imports and collectors.

* **Tools.** `canvas_snapshot` returns one view with its revision, catalog types and allowed operations. `canvas_act` validates operations and stores one proposal; it never changes a file or the canvas. Names carry the `canvas_` prefix so they stay unique behind a gateway that exposes unprefixed names. The earlier hand-written tools `read_model`, `validate_archjson` and `write_model` are removed; no aliases are kept.
* **Provenance.** A proposal records the authenticated principal, the MCP client, a source kind (`agent`, `collector`, `import`, `human`), a reason, and per operation evidence and a confidence. A collector source requires a confidence. The caller cannot set principal or client.
* **Permissions.** Two levels, `read` and `edit`, decided by the PolicyEngine. No MCP permission store. An MCP session without an authenticated principal is an `agent`, never the local `human`.
* **Human confirmation.** Only a `human` with write access accepts a proposal, in whole or in part. A proposal on an old revision is stale and cannot be accepted.
* **MCP App (next change, `lw-chg-005`).** The server declares the `io.modelcontextprotocol/ui` extension and serves the canvas view as a `ui://` resource with MIME type `text/html;profile=mcp-app`. The view is self-contained, uses IBM Plex with a system fallback for Chinese, and declares no extra `resourceDomains`. It is read-only by default, and edits go through `canvas_act`. The host runs it in a sandboxed iframe on a separate origin with a CSP built from declared domains, as the MCP Apps specification requires. The first host to try is Grok Build (the official matrix lists it as Cursor; vendor documentation confirms MCP Apps). In the same change, `packages/arch-agent` is deleted. No deprecated copy is kept in code or documentation.
* **Deferred.** Agent Client Protocol; collectors; a terminal node; moving the canvas to DOM; partial accept of a proposal (`lw-chg-009-proposal-partial-accept`).

### Consequences

* Good, because any MCP client can propose edits with no custom code, and a person sees source, evidence and confidence before accepting.
* Good, because the collector entry point exists before collectors do.
* Good, because the MCP App reuses the tools and the proposal path.
* Bad, because the SDK becomes a new dependency, possibly with a second major of `zod`, and the hand-written handler and its three tool names are removed in the same change.
* Bad, because the MCP Apps specification and the `tui` repository are young (Stable 2026-01-26 and v0.2.0); names and fields can change. The server isolates them behind one module.
* Bad, because host support for MCP Apps differs between clients and is tracked by the community; support in the agents named above is not verified.

### Confirmation

`lw-chg-004` acceptance scenarios AC-1 to AC-13 (SDK client tests over both transports and e2e for the review panel); the threat rows TH-13 to TH-16 in the requirements; `bun run check:lockfile` for the dependency source; for the MCP App, an e2e run inside the ext-apps `basic-host` and the agentgateway contour test in `lw-chg-006`.

## Pros and Cons of the Options

### Keep the hand-written handler

* Good, because it exists and has tests.
* Bad, because it skips initialization, has no stdio, and every protocol change is our work.

### A built-in agent only

* Good, because the product controls the whole loop.
* Bad, because every external agent the maintainer uses stays outside it, and a provider client lives in the application (LW-FR-AGT-004 keeps it behind a gateway).

### MCP server on the SDK with `snapshot` and `act`

* Good, because it is the common protocol, with proposals and human confirmation as a fixed rule.
* Bad, because a second integration surface (the review panel) must be built.

### Agent Client Protocol

* Good, because it targets editor-hosted agents.
* Bad, because the agents named for this work already speak MCP; deferred, not rejected.

## More Information

* MCP specification, revision 2026-07-28 (source in the modelcontextprotocol repository): https://github.com/modelcontextprotocol/modelcontextprotocol/tree/main/docs/specification/2026-07-28
* MCP Apps, Stable 2026-01-26: https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx
* `tui/agent` guide: https://github.com/vercel-labs/tui/blob/main/apps/docs/content/docs/guides/agents.mdx
* agentgateway documentation, page "MCP Apps" (standalone, latest): MCP Apps pass through the gateway; with several targets the `ui://` authority is rewritten. The documentation site is not on the URL allowlist of `scripts/check-forbidden.sh`, so no link is given here.
* Related: ADR-005, ADR-009, ADR-010, ADR-011, ADR-016.
