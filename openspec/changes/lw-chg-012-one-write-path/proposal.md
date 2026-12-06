# Proposal

## Why

`PUT /api/models/:id` and `POST /api/models/:id/save` write the file and answer `200 {ok:true}`, but an open tab keeps the old model. There is no HTTP import or export. In `no-auth` mode every REST caller is the local human, so an agent can write directly or accept its own proposal over REST, which bypasses the rule that only a person decides (lw-chg-004 AC-12).

## What Changes

- One write path: validate, apply to the live room, persist, audit. Used by `PUT`, `save`, the new `import`, template instantiate and an accepted proposal.
- Responses carry `applied` (`room` or `file`) and `revision`. `If-Match: <revision>` on writes; a mismatch is `409 CONFLICT`.
- `POST /api/models/:id/import` (same body as `PUT`) and `GET /api/models/:id/export?format=archjson|markdown|png`.
- The browser UI gets a human session; REST callers without it are `agent` principals. Agent principals cannot write models over REST or decide proposals.

Out of scope: Authentication or OIDC; autosave; offline editing; a compatibility switch for the old `no-auth` REST behaviour.

Depends on (must be on `main` before this change starts): `lw-chg-010-stable-ids-structured-errors`.

## Capabilities

### New Capabilities

- `write-path`: see `specs/write-path/spec.md`.
- `agent-writes-via-proposal`: see `specs/agent-writes-via-proposal/spec.md`.

### Modified Capabilities

## Impact

See `design.md` and `tasks.md`.

## Traceability

- Status: done
- Requirements: LW-FR-AGT-015, LW-FR-EDT-010, LW-FR-AGT-006, LW-FR-REV-005
- Design: none
- Milestone: v0.2.0
- Issues: #24, #36
- Approval: approved by the maintainer under his standing permission of 2026-12-06 (chat, for mess-systems/linked-workspace on that day). Merging this pull request records it. No Figma Dev Mode status was set for this change.
- Done: implemented in PR #53 (merged).
