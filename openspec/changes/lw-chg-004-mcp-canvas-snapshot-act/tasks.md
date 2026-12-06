# Tasks

No GitHub issue exists yet. When it does, put its number into the group titles and into the Traceability section of `proposal.md`.

## 1. SDK and transports

- [x] 1.1 Choose and add the MCP TypeScript SDK package (see Open Questions 5 in `design.md`) through the `add-dependency` skill; record a `DECISIONS-NIGHT.md` entry; run `bun run check:lockfile` (verified by `check:lockfile`, covers AC-1 and AC-2)
- [x] 1.2 Rebuild `/mcp` on the SDK Streamable HTTP transport inside the workspace process, including `GET` and `DELETE`, with the same CORS, policy and audit hooks (verified by AC-2)
- [x] 1.3 Add `mess-arch mcp --workspace <dir>` over stdio on the same server code (verified by AC-1)

## 2. Schemas and snapshot

- [x] 2.1 Write `schemas/mcp/canvas-snapshot.json` and `schemas/mcp/canvas-act.json` and a test that validates fixture outputs against them (verified by AC-3)
- [x] 2.2 Implement `canvas_snapshot`: one view, revision hash of the canonical document, catalog types, allowed operations, pending proposals (verified by AC-3)

## 3. Act, validation and preview

- [x] 3.1 Implement operation validation against the schema and the catalog, `tempId` resolution, atomic failure with the index of each failing operation (verified by AC-4 and AC-5)
- [x] 3.2 Build the preview of the model after the proposal and validate it against the schema (verified by AC-4)
- [x] 3.3 Remove `read_model`, `validate_archjson` and `write_model`. No aliases. Tests that called them use `canvas_snapshot` and `canvas_act`. A call to a removed name is an unknown-tool error (verified by a unit test; covers LW-FR-AGT-005 through `canvas_act`)

## 4. Provenance and storage

- [x] 4.1 Proposal store as files under `.proposals/<modelId>/`, next to the model, written atomically and visible in git; remove the in-memory `Map` (verified by a restart test, covers AC-9 and AC-13)
- [x] 4.2 Server-side provenance: principal from the AuthProvider, client from `initialize`, `agent` kind for unauthenticated MCP sessions; validate `source.kind`, `confidence` and evidence (verified by AC-7)
- [x] 4.3 Open proposal limit per principal, deployment parameter with default 20, documented in `docs/deployment.md` (verified by AC-8)

## 5. Access levels and audit

- [x] 5.1 Build `tools/list` per principal and deny `canvas_act` without `edit` through the PolicyEngine, with no MCP permission store (verified by AC-6)
- [x] 5.2 Audit entries for `canvas_act`, denials, accept and reject with both subjects (verified by AC-8, AC-12 and AC-14)

## 6. Review panel (waits for LW-UI-022)

- [x] 6.1 Proposal list and detail view with author, client, reason, evidence, confidence and diff, all as plain text; strings in three locales (verified by AC-9)
- [x] 6.2 Accept all and reject; re-validate before apply through the REV-002 path (verified by AC-11, AC-12 and AC-14). Partial accept is out of scope (see `lw-chg-009-proposal-partial-accept`)
- [x] 6.3 Stale mark and disabled accept with the reason (verified by AC-13)

## 7. Tests

- [x] 7.1 SDK client tests over both transports for AC-1 to AC-8, titles carry `[lw-chg-004-mcp-canvas-snapshot-act/AC-n]`
- [x] 7.2 Playwright e2e for AC-9, AC-11, AC-12, AC-13 and AC-14 at three viewports, proposals created through the SDK client
- [ ] 7.3 Tag implementations with OpenFastTrace markers (`[impl->req~LW-FR-AGT-012~1]` and so on) once the requirement files exist

## 8. Docs and decision record

- [x] 8.1 README section "Connect an agent": stdio command, `/mcp` address, access levels, what `canvas_act` does and does not do
- [x] 8.2 `bun run preview` prints the `/mcp` address and the stdio command
- [ ] 8.3 Leave ADR-019 as accepted (set in the approval pull request); do not reopen it

## 9. Acceptance run

- [ ] 9.1 Pull request description lists AC-1 to AC-9 and AC-11 to AC-14 with steps, expected result and the test title for each (AC-10 is reserved, moved to `lw-chg-009`)
- [ ] 9.2 Manual run by the maintainer with MCP Inspector and at least one real MCP client against the review stand; record findings in the pull request

## 10. Close out

- [ ] 10.1 Mark the change done and regenerate `docs/plan/NEXT.md`
- [ ] 10.2 Update the coverage rows of the nine requirements of this change in mess-systems/requirements
