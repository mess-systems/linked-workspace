# Proposal

## Why

Model ids are `${templateId}-${randomUUID().slice(0, 8)}`. In the 2026-12-06 agent run a preview restart changed `cloud-web-service-8d8dfa53` to `cloud-web-service-a29ac1a7`, and `canvas_snapshot` answered `Model not found` with no candidates. Errors are plain strings in several shapes, so an agent cannot react to them. Two models named "Test1" exist side by side.

## What Changes

- Readable, stable model ids: `<templateId>-<slug of the model name>`.
- Duplicate model names (case-insensitive, after trimming) are rejected when a model is created.
- One error shape on HTTP and MCP: `{code, message, hint?, details?, doc?}`, published as `schemas/errors/error.json`.
- `MODEL_NOT_FOUND` lists the available models in `details.available`.
- A client that uses an older MCP handshake gets an actionable hint.

Out of scope: Renaming ids of models that already exist; authentication; new MCP tools (lw-chg-013).

Depends on (must be on `main` before this change starts): none.

## Capabilities

### New Capabilities

- `stable-ids`: see `specs/stable-ids/spec.md`.

### Modified Capabilities

## Impact

See `design.md` and `tasks.md`.

## Traceability

- Status: done
- Requirements: LW-FR-AGT-019
- Design: none
- Milestone: v0.2.0
- Issues: #28
- Approval: approved by the maintainer under his standing permission of 2026-12-06 (chat, for mess-systems/linked-workspace on that day). Merging this pull request records it. No Figma Dev Mode status was set for this change.
- Done: implemented in PR #40 (merged); acceptance follow-up in PR #45 (merged).
