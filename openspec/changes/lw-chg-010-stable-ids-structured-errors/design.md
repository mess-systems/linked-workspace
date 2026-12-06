# Design

## Context

Model ids are `${templateId}-${randomUUID().slice(0, 8)}`. In the 2026-12-06 agent run a preview restart changed `cloud-web-service-8d8dfa53` to `cloud-web-service-a29ac1a7`, and `canvas_snapshot` answered `Model not found` with no candidates. Errors are plain strings in several shapes, so an agent cannot react to them. Two models named "Test1" exist side by side.

## Goals / Non-Goals

**Goals:**

- Readable, stable model ids: `<templateId>-<slug of the model name>`.
- Duplicate model names (case-insensitive, after trimming) are rejected when a model is created.
- One error shape on HTTP and MCP: `{code, message, hint?, details?, doc?}`, published as `schemas/errors/error.json`.
- `MODEL_NOT_FOUND` lists the available models in `details.available`.
- A client that uses an older MCP handshake gets an actionable hint.

**Non-Goals:**

- Renaming ids of models that already exist; authentication; new MCP tools (lw-chg-013).

## Decisions

- Id rule: `<templateId>-<slug>`, where the slug is the model name lowercased, with every run of characters outside `[a-z0-9]` replaced by one `-` and leading or trailing `-` removed. If the slug is empty (for example a name only in Cyrillic or Chinese), the slug is `model-<n>` with the lowest free `n`. Ids of existing models are not changed; the id is the file name, so a restart that keeps the data directory keeps every id. Find and remove the cause of re-keying in the preview stand (`scripts/preview.ts` and `apps/workspace/src/workspace/templates.ts`).
- Duplicate names: compare `name.trim().toLocaleLowerCase()` against all models of the workspace. The error code is `DUPLICATE_NAME` and `details.existing` holds `{id, name}`.
- Error codes are UPPER_SNAKE_CASE. Start set: `MODEL_NOT_FOUND`, `DUPLICATE_NAME`, `VALIDATION_FAILED`, `CONFLICT`, `FORBIDDEN`, `PROPOSAL_NOT_FOUND`, `STALE_PROPOSAL`, `PROPOSAL_LIMIT`, `TOO_LARGE`, `NOT_INITIALIZED`, `INTERNAL`. HTTP status codes stay as today; only the body changes. Every existing error path (including the lowercase codes from lw-chg-004 such as `too_large` and `invalid_request`) moves to the new shape. No old shape or alias is kept.
- MCP tool errors return `isError: true` with the error object as `structuredContent` and its `message` as text content.
- `hint` is one English sentence that tells the caller what to do next. `doc` is a relative link into the README or `docs/agents.md` when such a section exists.
- Older handshake: when the SDK rejects a request because of protocol revision or envelope, the error hint names MCP revision 2026-07-28 and the official TypeScript SDK.

## Risks / Trade-offs

- Scope creep into neighbouring changes of the same epic. Keep to the scenarios; put anything else in the report as a follow-up.

## Figma

- No new frame.

## Requirements

- LW-FR-AGT-019

## Open Questions

None. If implementation needs a decision that is not here, record it in `DECISIONS-NIGHT.md` and in the report.
