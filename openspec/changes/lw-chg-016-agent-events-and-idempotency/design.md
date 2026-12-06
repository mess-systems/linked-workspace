# Design

## Context

An agent polls to learn that a proposal was decided or a model changed. A retry after a timeout can create a duplicate proposal.

## Goals / Non-Goals

**Goals:**

- Server-sent events on the existing event channel: `models.changed` (id, revision, source), `proposal.decided` (proposalId, status, by), `model.created`.
- Stable event ids and `Last-Event-ID` replay for a short window.
- `idempotencyKey` on `canvas_act` (and on `model_create` and `canvas_import` when lw-chg-014 is on main).

**Non-Goals:**

- WebSocket events for agents; push to MCP clients through MCP notifications.

## Decisions

- Use the existing SSE channel of the workspace; if there is none for agents, add `GET /api/events` with the same auth and policy as REST reads. Record which in `DECISIONS-NIGHT.md`.
- Replay window: the last 500 events or 10 minutes, whichever is smaller, kept in memory.
- Idempotency: dedupe by principal plus key; the key is stored with the proposal, so a repeat after a restart still returns the same proposal. A repeat with a different body returns `CONFLICT`.
- Events carry the revision; `canvas_snapshot` at that revision matches the event.

## Risks / Trade-offs

- Scope creep into neighbouring changes of the same epic. Keep to the scenarios; put anything else in the report as a follow-up.

## Figma

- No new frame.

## Requirements

- LW-FR-AGT-017

## Open Questions

None. If implementation needs a decision that is not here, record it in `DECISIONS-NIGHT.md` and in the report.
