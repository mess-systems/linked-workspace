# Design

## Context

`PUT /api/models/:id` and `POST /api/models/:id/save` write the file and answer `200 {ok:true}`, but an open tab keeps the old model. There is no HTTP import or export. In `no-auth` mode every REST caller is the local human, so an agent can write directly or accept its own proposal over REST, which bypasses the rule that only a person decides (lw-chg-004 AC-12).

## Goals / Non-Goals

**Goals:**

- One write path: validate, apply to the live room, persist, audit. Used by `PUT`, `save`, the new `import`, template instantiate and an accepted proposal.
- Responses carry `applied` (`room` or `file`) and `revision`. `If-Match: <revision>` on writes; a mismatch is `409 CONFLICT`.
- `POST /api/models/:id/import` (same body as `PUT`) and `GET /api/models/:id/export?format=archjson|markdown|png`.
- The browser UI gets a human session; REST callers without it are `agent` principals. Agent principals cannot write models over REST or decide proposals.

**Non-Goals:**

- Authentication or OIDC; autosave; offline editing; a compatibility switch for the old `no-auth` REST behaviour.

## Decisions

- Write path as in ADR-020 "Room first". If a room is open the document is replaced in the room (`replaceProjectInYDoc`, the accept path of lw-chg-004) and persisted; the response says `applied: "room"`. If no room is open the file is written through the same validation, history and audit, and the response says `applied: "file"`. A write that cannot update an open room returns `409 CONFLICT` with the current revision and changes nothing.
- `revision` is the value of `modelRevision` from lw-chg-004. `If-Match` carries that value.
- Export uses the same functions as the editor Export (`.archjson`, Markdown of the active or all views) and the headless renderer for PNG (`view` query parameter, default the first view).
- Human session: when the server serves the editor page it sets a cookie `lw_ui` (random per server process, `HttpOnly`, `SameSite=Strict`, `Path=/`). A REST request with a valid `lw_ui` cookie, and with a same-origin `Origin` header when the header is present, is the human principal of the current auth mode. In `no-auth` mode a REST request without it is an `agent` principal with id `rest-anonymous`. With an AuthProvider that authenticates, the provider's principal kind applies as today.
- Agent principals: `PUT`, `save` and `import` return `403 AGENT_WRITE_REQUIRES_PROPOSAL` with a hint that names `canvas_act` (and `model_create` once lw-chg-014 lands). Accept and reject return `403 FORBIDDEN` through the existing decide path. Both are audited with principal kind and id. The error code is UPPER_SNAKE_CASE per lw-chg-010; issue #36 used a lowercase form, this change wins.
- This separates the browser UI from scripted callers on the same machine; it is not authentication. A process that imitates the browser can still pass. State this in the README.
- First-party callers (tests, `scripts/preview.ts`, `arch-cli`) that use REST writes either load the editor page first to get the cookie or move to the file path. Record each case in the report.

## Risks / Trade-offs

- Scope creep into neighbouring changes of the same epic. Keep to the scenarios; put anything else in the report as a follow-up.

## Figma

- No new frame.

## Requirements

- LW-FR-AGT-015
- LW-FR-EDT-010
- LW-FR-AGT-006
- LW-FR-REV-005

## Open Questions

None. If implementation needs a decision that is not here, record it in `DECISIONS-NIGHT.md` and in the report.
