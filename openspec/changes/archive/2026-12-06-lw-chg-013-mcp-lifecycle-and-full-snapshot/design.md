# Design

## Context

Over MCP an agent can only snapshot a model id it already knows and act. `canvas_snapshot` drops relation labels and properties, element tags and documentation, and view containers, so an agent cannot read back what it wrote. There is no way to list models, read one, check a proposal or validate without creating a proposal.

## Goals / Non-Goals

**Goals:**

- `canvas_snapshot` returns the full model body for the view, gated by `include`; the default for an agent is the full snapshot.
- A round-trip utility and test: snapshot, reconstruct `.archjson`, snapshot again.
- New tools: `list_models`, `get_model`, `proposal_list`, `proposal_get`, `validate_operations`. `canvas_act` gains `dryRun`.
- `initialize` returns `instructions` with the workspace, the model list and the propose-then-review workflow.

**Non-Goals:**

- Idempotency keys and events (lw-chg-016); `model_create` and import proposals (lw-chg-014); `render_png` (lw-chg-017).

## Decisions

- Snapshot fields: elements `id, type, name, description, documentation, tags, properties`; relations `id, type, source, target, label, properties`; view `id, name, description, style, edgeRouting, containers, compositeSymbols, presentationDefaults, aspectPresentation`; layout `ref, x, y, w, h` and container membership. `include` is a list of `elements`, `relations`, `layout`, `view`, `catalog`; omitted means all.
- Round-trip: `snapshotToArchjson(snapshot)` rebuilds the document for a single-view model and the view part for a multi-view model. Byte-stable means equal after the canonical JSON serialisation the workspace already uses for saving.
- `get_model` returns the whole document or one view with the same fidelity as the snapshot. `list_models` returns `[{id, name, views, revision}]` for models the caller may read.
- `proposal_list` and `proposal_get` return status (`open`, `accepted`, `rejected`), `stale`, author, client, decision with the deciding principal, and timestamps.
- `validate_operations` and `canvas_act` with `dryRun: true` run the same validation and preview code as `canvas_act`, return per-operation `{ok, error?, hint?}` and the preview, and create nothing, including no audit entry for a proposal.
- Access: `list_models`, `get_model`, `proposal_*` need `read`; `validate_operations` needs `edit` like `canvas_act`. Errors use the lw-chg-010 shape.
- Add the new tools and fields to `schemas/mcp/` and to the README tool reference.

## Risks / Trade-offs

- Scope creep into neighbouring changes of the same epic. Keep to the scenarios; put anything else in the report as a follow-up.

## Figma

- No new frame.

## Requirements

- LW-FR-AGT-016
- LW-FR-AGT-017

## Open Questions

None. If implementation needs a decision that is not here, record it in `DECISIONS-NIGHT.md` and in the report.
