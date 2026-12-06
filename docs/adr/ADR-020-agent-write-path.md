---
status: "proposed"
date: 2026-12-06
amends: ADR-019
decision-makers: maintainer
consulted: research agent (external AI agent session)
informed: contributors and coding agents
---

# ADR-020. One write path and a self-describing agent surface

## Context and Problem Statement

[ADR-019](ADR-019-mcp-canvas-server-and-mcp-app.md) delivered the MCP canvas server with `canvas_snapshot` and `canvas_act`, a proposal review panel and provenance. On 2026-12-06 an external AI agent (opencode, Streamable HTTP, MCP revision 2026-07-28) used the preview stand end to end and created a new model, "WordPress on AWS" (34 elements, 64 relations, one view). The run met the requirements of ADR-019 but exposed gaps between what the API says and what a person sees:

* `PUT /api/models/:id` and `POST /api/models/:id/save` with a `project` body return `200 {ok:true}` and write the `.archjson` file, but they do not update the live Yjs document. An open tab keeps showing the previous model until a person imports the file by hand. The API reports success for a change that is not applied.
* There is no HTTP or MCP import entry point; the only way to replace a model is the hidden `<input type="file">` in the editor.
* `canvas_snapshot` is lossy: relations lose `label` and `properties`, elements lose `tags` and `documentation`, and views lose `containers`, `compositeSymbols` and presentation layers. An agent cannot read back what it wrote, so it cannot verify or round-trip.
* The MCP surface has no lifecycle tools: no `list_models`, no `get_model`, no way to read proposal status, and no dry-run. `canvas_act` requires `modelId` out of band and creates a proposal as its only validation output.
* An agent cannot propose a new model. `canvas_act` requires an existing `modelId`, so creating a model means a direct whole-document `PUT`, outside the policy and proposal contour.
* Model ids are `${templateId}-${crypto.randomUUID().slice(0, 8)}` (`apps/workspace/src/workspace/templates.ts`). A preview restart changes the id, and `canvas_snapshot` for an old id answers `Model not found` without listing candidates.
* The type catalog is a list of names (`APPLICATION_COMPONENT`, `NODE`, ...). Allowed relations, required properties, default size and human labels are not exposed; property keys such as `cloud.kind` are a de-facto convention copied from a template.
* Layout is manual coordinates. The renderer reserves 14 px for the property line and silently skips the title when the node is too short (`packages/arch-render/src/editor/nodes.ts`), so a schema-valid model can render as empty boxes.

Requirements: LW-FR-AGT-005, LW-FR-AGT-010 to LW-FR-AGT-014, LW-FR-REV-002, LW-FR-REV-005, LW-FR-REV-006, LW-FR-ACC-006, LW-FR-ACC-009, LW-FR-RND-008 to LW-FR-RND-010.

This record amends ADR-019: it keeps the MCP canvas server, the proposal contour and the rule that a person applies, and changes how writes reach the live document and what the agent surface exposes.

Proposed requirements, reserved as draft rows in [mess-systems/requirements](https://github.com/mess-systems/requirements/tree/main/requirements/linked-workspace) by mess-systems/requirements#9:

* LW-FR-AGT-015: a successful write through any API is visible in an open canvas.
* LW-FR-AGT-016: a snapshot is lossless enough to reconstruct the model (round-trip).
* LW-FR-AGT-017: agent lifecycle tools: list, get, proposal status, dry-run.
* LW-FR-AGT-018: an agent can propose a new model; only a person applies it.
* LW-FR-AGT-019: stable model identity and structured errors with candidates.
* LW-FR-AGT-020: a self-describing type catalog (allowed relations, properties, default size, label).
* LW-FR-AGT-021: a whole-model import proposal that is not limited by the 200-operation cap.
* LW-FR-RND-011: layout assistance and layout validation (clipped titles, overlaps, nodes outside a container). LW-FR-RND-010 keeps the text inside a node (no overlap, truncation with an ellipsis); LW-FR-RND-011 adds placement strategies, automatic layout and validation warnings, and states that the property line is dropped before the title, which is never removed.
* LW-FR-EDT-010: HTTP import/export entry points mirroring the editor actions.

## Decision Drivers

* A green API answer must describe reality. Silent divergence between the file and the canvas is the most expensive failure for an agent, because it removes the feedback loop.
* An agent must be able to discover, read, validate and then propose without reading the source tree or a template.
* A person remains the only applier of a change (ADR-005, ADR-019); the write path must not add a second, ungated way in.
* One implementation of the model API: the editor, HTTP and MCP must share validation and apply logic.
* The review stand is ephemeral by design; it must not pretend otherwise.

## Considered Options

* **Status quo plus documentation.** Keep the file/room split, document "PUT does not update an open tab", add a note to the README.
* **File first.** Stop treating Yjs as the write target: write `.archjson` and broadcast a replace to connected clients.
* **Room first (chosen).** The live Yjs document is the write target. Every write (editor, HTTP, MCP accept) goes through one command path: validate, apply to the room, persist a snapshot with history and audit, return the applied revision.
* **A separate agent API.** A second endpoint family and tool surface dedicated to agents.

## Decision Outcome

Chosen option: **"Room first"**, with a self-describing agent surface, because it removes the dual source of truth, keeps one validator and one apply path, and gives agents the read-back they need while leaving the person in control.

### Write path

* All writes go through one path: `validate → apply to room → persist snapshot → audit`. `PUT /api/models/:id`, `POST /api/models/:id/save`, `POST /api/models/:id/import`, a template instantiate and an accepted proposal use it.
* If a room is open, the change is applied to the room and to the file. If no room is open, the room is loaded, the change applied, the snapshot written and the room released. A write must never return `ok` with `applied: "file"` while a room holds a different document; that case is a `409 conflict` with the current revision.
* Every response carries `applied: "room" | "file"` and the resulting `revision`. Conditional writes use `If-Match: sha256:...`.
* `POST /api/models/:id/import` accepts an `.archjson` document (the same body as `PUT`, same schema) and is the documented import entry point. `GET /api/models/:id/export?format=archjson|markdown|png` mirrors the editor's Export.

### Snapshot fidelity

* `canvas_snapshot` returns `label`, `properties`, `tags` and `documentation` on elements, `label` and `properties` on relations, and `containers`, `compositeSymbols`, `presentationDefaults` and `aspectPresentation` on the view, gated by `include`.
* Confirmation is a round-trip test: `snapshot → archjson → snapshot` is byte-stable on the model body, and the exported document passes `validate:archjson`.

### Agent surface

* New MCP tools: `list_models`, `get_model`, `proposal_list`, `proposal_get`, `validate_operations` (dry-run, creates nothing), `render_png`, and `model_create` (a proposal, applied by a person). `canvas_act` gains `dryRun` and `idempotencyKey`; `initialize` returns `instructions` with the workspace root, the model list and the act-then-review workflow.
* A whole-model change is a single proposal that is not split by the 200-operation cap and does not churn `baseRevision` between batches.
* Errors are structured on both HTTP and MCP: `{code, message, hint, details?, doc?}`. `MODEL_NOT_FOUND` lists the available models. The MCP handshake keeps the modern envelope but returns an actionable hint when a client uses a legacy handshake.

### Identity and catalog

* Model ids are stable for a given workspace: the template slug plus a slug of the model name, or an alias table that resolves a name to the current id. The preview must not change ids on restart when `DATA_DIR` is kept.
* `describe_type(type)` and the catalog in `canvas_snapshot` expose the human label, layer, allowed relations with direction, required and optional property keys, a default node size and one example. `cloud.kind` and similar vocabularies are validated against a registry instead of being free text.

### Layout and rendering

* `place` accepts a strategy (`below`, `right`, `inside`, `row`) in addition to coordinates; `auto_layout` is available as an operation. Default sizes come from the type catalog.
* Validation warns when a node is too small for its title and property line, when nodes overlap, and when a node lies outside its container. The renderer must not silently drop a title: either it shrinks the text or the validator rejects the layout.

### Operations

* `models.changed` and `proposal.decided` are emitted over the existing SSE channel so an agent can react without polling.
* The preview stand shows a banner that its data is ephemeral, and the README section on MCP states it.

### Consequences

* Good, because a write is observable in the same document a person sees, so an agent can verify its own work.
* Good, because one validator and one apply path remove a class of "works through the API, not in the UI" bugs.
* Good, because a self-describing catalog lets an agent build a valid model without reading source or a template.
* Bad, because applying to a room needs the server to load a document for headless writes; memory and startup cost grow with the number of models written without an open tab.
* Bad, because stable ids and aliases add a migration for existing workspaces and a resolution step on every read.
* Bad, because the 200-operation cap and `baseRevision` were deliberate safety limits; a bulk import proposal needs its own diff preview and size limit.

### Confirmation

* E2E: an HTTP import is visible in an already open tab without reload; the response says `applied: "room"`.
* E2E: `canvas_snapshot` round-trips a fixture model and the export passes `validate:archjson`.
* SDK test: `list_models`, `get_model`, `validate_operations` (no proposal created), `proposal_get` status, `model_create` proposal.
* Unit test: the renderer never drops a title for a schema-valid default-size node; the validator reports a clipped label.
* A conformance fixture (golden `.archjson` plus golden PNG) is rendered in CI.

## Pros and Cons of the Options

### Status quo plus documentation

* Good, because it costs nothing and touches no code.
* Bad, because the agent still cannot trust a success response, and the gap is exactly where an agent has no eyes.

### File first

* Good, because the file is already the durable artifact and the history store.
* Bad, because a broadcast replace loses concurrent edits, awareness and undo in the same room; it turns a collaborative document into a leader-write.

### Room first (chosen)

* Good, because it matches how the editor already works and how proposals are accepted today (`replaceProjectInYDoc` in the accept path).
* Bad, because headless writes must materialize a room, and the server owns that lifecycle.

### A separate agent API

* Good, because it could be shaped for agents without compatibility constraints.
* Bad, because it duplicates validation, apply and provenance, which is the failure mode this record exists to remove.

## More Information

* Predecessor: [ADR-019](ADR-019-mcp-canvas-server-and-mcp-app.md).
* Agent contract and tool reference: [`README.md`](../../README.md#connect-an-agent-mcp).
* Preview stand: [`scripts/preview.ts`](../../scripts/preview.ts).
* Follow-up work: epic #23 with sub-issues #24 to #33, and issue #36 (agent writes only through a proposal). OpenSpec changes `lw-chg-010` to `lw-chg-017` implement this record (approval in PR #39).
* Implemented predecessor: `openspec/changes/lw-chg-004-mcp-canvas-snapshot-act` (PR #35).
