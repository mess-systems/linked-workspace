# Feature specifications (OpenSpec)

Canonical feature specifications for linked-workspace live here, in the [OpenSpec](https://github.com/Fission-AI/OpenSpec) layout (`schema: spec-driven`, CLI `@fission-ai/openspec`). Figma Specs may hold drafts next to a frame, but the text in this directory is the one that counts. See [ADR-016](../docs/adr/ADR-016-requirements-design-spec-workflow.md).

- `specs/`: current, accepted behaviour by capability. Empty until the first change is archived.
- `changes/<name>/`: a proposed change: `proposal.md`, `design.md`, `tasks.md` and delta specs in `specs/`.
- `changes/archive/`: changes that shipped.

Rules:

- A change references requirements (`LW-FR-*`, `LW-NFR-*` in [mess-systems/requirements](https://github.com/mess-systems/requirements/tree/main/requirements/linked-workspace)) and designs (`LW-UI-*` in [`docs/design/index.yaml`](../docs/design/index.yaml)) by ID. The delta specs restate only the scenarios needed to verify the change; the requirement registry stays the source of the requirement text.
- Change status lives in the `## Traceability` section of `proposal.md`: `proposed → approved → in-progress → done`, then the change is archived after the release. Agents write `proposed`; the maintainer approves in the pull request.
- After changing a proposal status run `bun run plan:next` and commit `docs/plan/NEXT.md`.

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
