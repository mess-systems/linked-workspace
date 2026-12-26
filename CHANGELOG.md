# Changelog

All notable changes to linked-workspace are documented here. The format follows
the release categories of `.github/release.yml`; full per-requirement notes are
generated with `bun run release:notes --milestone <tag>`.

## v0.2.0 - 2026-12-09

First tagged release. Milestone v0.2.0: 26 merged pull requests.

### Features

- Reliable agent write path (ADR-019): MCP tools `canvas_snapshot`, `canvas_act`,
  `model_create`, `canvas_import`, `describe_type`, `render_png`; agents only
  propose, a person accepts in the review panel.
- Proposal review panel with diff summary, preview PNG and partial accept
  (per-operation selection with cascade-disable of dependent operations).
- Self-describing type catalog: per-type metadata, allowed relations, property
  registry and default sizes; `describe_type` over MCP.
- Agent event channel `GET /api/events` (SSE) with `Last-Event-ID` replay, and
  `idempotencyKey` on `canvas_act`, `model_create` and `canvas_import`.
- Read-only mode: every write action disabled with an accessible reason.
- One write path for HTTP and MCP; whole-document import/export beyond the
  200-operation cap with a size limit.
- Agent documentation (`docs/agents.md`), llm-off hint, CI conformance fixture
  and `--json` CLI output.
- Demo on Cloudflare (Worker + one throwaway container per session,
  Turnstile, cost caps in code); deployment is a maintainer runbook step.

### Fixes

- One write path and UI session handling hardened; acceptance tests for every
  scenario of the shipped changes.
- e2e port collision between the demo siteverify mock and the agent-off spec
  (siteverify moved to 8200).

### Documentation

- ADR-019 MCP canvas server, ADR-020 demo on Cloudflare Containers,
  demo operations runbook, agent recipes and conformance notes.

### Known limitations

- The demo at `demo.gov.ext.svc.mess.systems`, internal only and reachable after connecting through `vpn.mess.systems`, is not deployed yet; deploy, smoke and
  the first Billable Usage measurement are maintainer steps (issue #44).
- Vendor cloud icon packs remain a separate proposal (issue #38).
- `lw-chg-020` canvas type icons is proposed, not approved (issue #71).
