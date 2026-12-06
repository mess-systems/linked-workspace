# Feature specifications (OpenSpec)

Canonical feature specifications for linked-workspace live here, in the [OpenSpec](https://github.com/Fission-AI/OpenSpec) layout (`schema: spec-driven`, CLI `@fission-ai/openspec`). Figma Specs may hold drafts next to a frame, but the text in this directory is the one that counts. See [ADR-016](../docs/adr/ADR-016-requirements-design-spec-workflow.md).

- `specs/`: current, accepted behaviour by capability, filled when a change is archived.
- `changes/<name>/`: a proposed or in-flight change: `proposal.md`, `design.md`, `tasks.md` and delta specs in `specs/`.
- `changes/archive/YYYY-MM-DD-<name>/`: a change that has been archived (the date is the day of the archive).

Rules:

- A change references requirements (`LW-FR-*`, `LW-NFR-*` in [mess-systems/requirements](https://github.com/mess-systems/requirements/tree/main/requirements/linked-workspace)) and designs (`LW-UI-*` in [`docs/design/index.yaml`](../docs/design/index.yaml)) by ID. The delta specs restate only the scenarios needed to verify the change; the requirement registry stays the source of the requirement text.
- Change status lives in the `## Traceability` section of `proposal.md`: `proposed → approved → in-progress → done`. Agents write `proposed`; the maintainer approves in a separate pull request. When the implementation pull request is merge-ready, set `Status` to `done` and archive the change in that same pull request (not later, and not at release or milestone close):

```bash
# from outside the repository root, or with a global openspec (`npx` inside a workspace can fail on the `overrides` field)
npx @fission-ai/openspec@2.3.0 archive <change-name> --yes
bun run plan:next
```

  Add `--skip-specs` only when the change has no capability delta. Commit the moved change, the updated `specs/` and `docs/plan/NEXT.md`. `bun run check:archive` fails if a change whose `Status` is `done` is still under `openspec/changes/`.

## Acceptance scenarios

Every change states how a person accepts it, as scenarios in the OpenSpec format inside its delta specs (`changes/<name>/specs/<capability>/spec.md`):

```markdown
#### Scenario: AC-1 Create element in read-only mode

- **WHEN** a user without write access activates the create-element button
- **THEN** no element is created and the button shows why
```

- The heading is `#### Scenario: AC-<n> <short title>`. Numbers start at 1 within a change and are never renumbered or reused. The full reference is `<change-name>/AC-<n>`, for example `lw-chg-002-read-only-mode/AC-1`.
- Write in user terms: what a person does and sees. Cover every acceptance sentence of the requirement. Add nothing the requirement does not say; put gaps in the `## Open Questions` section of `design.md`.
- Tests carry the reference in their title, for example `[lw-chg-002-read-only-mode/AC-1] create button is disabled`. The pull request lists every scenario with steps and the expected result (`.github/pull_request_template.md`).
- `bun run check:acceptance` checks the format. It skips a change whose Traceability Status is `proposed` and which has no spec deltas and no `tasks.md` (proposal-only drafts under ADR-016). It also runs inside `bun run test`.
- `lw-chg-001-inspector` now uses the same `AC-<n>` ids as every other change.

See [docs/acceptance-and-release.md](../docs/acceptance-and-release.md) for the review stand, the acceptance rule and release notes.

Validate locally with `npx @fission-ai/openspec validate --all --strict` (run it outside the repository root or with a global install, because npx inside this workspace trips over the `overrides` field).
