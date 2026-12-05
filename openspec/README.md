# Feature specifications (OpenSpec)

Canonical feature specifications for linked-workspace live here, in the [OpenSpec](https://github.com/Fission-AI/OpenSpec) layout (`schema: spec-driven`, CLI `@fission-ai/openspec`). Figma Specs may hold drafts next to a frame, but the text in this directory is the one that counts. See [ADR-016](../docs/adr/ADR-016-requirements-design-spec-workflow.md).

- `specs/`: current, accepted behaviour by capability. Empty until the first change is archived.
- `changes/<name>/`: a proposed change: `proposal.md`, `design.md`, `tasks.md` and delta specs in `specs/`.
- `changes/archive/`: changes that shipped.

Rules:

- A change references requirements (`LW-FR-*`, `LW-NFR-*` in [mess-systems/requirements](https://github.com/mess-systems/requirements/tree/main/requirements/linked-workspace)) and designs (`LW-UI-*` in [`docs/design/index.yaml`](../docs/design/index.yaml)) by ID. The delta specs restate only the scenarios needed to verify the change; the requirement registry stays the source of the requirement text.
- Change status lives in the `## Traceability` section of `proposal.md`: `proposed → approved → in-progress → done`, then the change is archived after the release. Agents write `proposed`; the maintainer approves in the pull request.
- After changing a proposal status run `bun run plan:next` and commit `docs/plan/NEXT.md`.

Validate locally with `npx @fission-ai/openspec validate --all --strict` (run it outside the repository root or with a global install, because npx inside this workspace trips over the `overrides` field).
