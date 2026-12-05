# Agent and contributor notes

This repository is **linked-workspace** from mess.systems: a live collaborative canvas, `.archjson` models, a Markdown wiki, headless PNG and Markdown export, compose import, and an optional diagram agent. One Bun process, default port `8080`. The shipped demo target is `demo` (fictional mess.systems workspace). See [README.md](README.md).

## Commands

```bash
bun install
bun dev                   # one-command dev (watch) at http://localhost:8080/
bun run start             # workspace UI at http://localhost:8080/
bun run start -- --target demo
./demo.sh                 # validate, render, short-lived server, tests
bun run verify            # boundaries + build + test + render:fixture
bun run test
bun run check:boundaries
bun run build

bun run validate:archjson -- --target demo mess-systems.archjson
bun run render:fixture    # tools/out/render-fixture/fixture.png
bun run export:markdown -- --input tools/fixtures/arch-diagram/sample.archjson --out /tmp/diagram.md
bun run export:diagram-doc -- --input tools/fixtures/workspace/archjson/mess-systems.archjson --out /tmp/diagram.md
bun run import:compose -- --file tools/fixtures/compose/sample-compose.yml --name sample

# The CLI binary name is mess-arch (same entry as bun run cli / bun run mess-arch):
#   bun run mess-arch -- validate:archjson --target demo mess-systems.archjson
```

The diagram agent is off unless you set `AGENT_BASE_URL`, `AGENT_API_KEY` and `AGENT_MODEL` to an OpenAI-compatible API that you control. Example: `https://gateway.ai.corp.svc.mess.systems/v1`. Do not put provider keys or internal hostnames in the repository.

Workspace data: `DATA_DIR=...` or `bun run start -- --target demo`. Demo data: [`tools/fixtures/workspace/`](tools/fixtures/workspace/).

## Conventions

- TypeScript, Bun, Vitest. Keep tests next to the code they cover.
- Examples and fixtures use only the fictional mess.systems organisation and the domains `mess.systems` and `example.com`.
- Do not add real hostnames, IP addresses, secret paths, access groups or names of other organisations.
- The type catalog in `metamodel/` is a list of type names and layers, not specification text. Do not copy text from the ArchiMate specification or any other third-party standard into the tree. This rule is about third-party standards only: feature specifications of linked-workspace itself belong in `openspec/` (see "Work intake").
- Agent changes to a model are proposals. A person applies them.
- Repository language is English: code, comments, documentation, commit messages and pull requests. Russian and Chinese appear only in localization catalogs and localized templates.
- Licence: AGPL-3.0-only for code, CC BY 4.0 for documentation. New TypeScript files get an SPDX header.
- Commit with a Developer Certificate of Origin (`git commit -s`).

## Work intake

How a person or an agent finds what to do next. Decision record: [docs/adr/ADR-016](docs/adr/ADR-016-requirements-design-spec-workflow.md).

Reading order:

1. [`docs/plan/NEXT.md`](docs/plan/NEXT.md): ready, in-progress and blocked changes with their blockers. It is generated; never edit it by hand.
2. The GitHub issue for the task, when one exists. Start coding only from a change listed under "Ready to implement".
3. The OpenSpec change in `openspec/changes/<name>/`: `proposal.md` (Traceability: status, requirements, design, milestone, issues), `design.md`, `tasks.md`, delta specs.
4. The requirements it names, by ID, in [mess-systems/requirements](https://github.com/mess-systems/requirements/tree/main/requirements/linked-workspace), and the designs it names, by `LW-UI-NNN`, through [`docs/design/index.yaml`](docs/design/index.yaml) (Figma node URL).

Source of truth:

| Artifact | ID | Where |
|---|---|---|
| Requirement | `LW-FR-<AREA>-NNN`, `LW-NFR-<AREA>-NNN` | mess-systems/requirements (English) |
| Design | `LW-UI-NNN` (Figma frame name starts with it) | Figma file `linked-workspace-editor-UI`, indexed in `docs/design/index.yaml` |
| Feature specification | OpenSpec change name | `openspec/changes/` (canonical; Figma Specs are drafts only) |
| Decision | `ADR-NNN`, one series | `docs/adr/` (new records use MADR 4.0, `docs/adr/template.md`) |
| Night-run decision | numbered entry | `DECISIONS-NIGHT.md`; a lasting decision becomes an ADR |
| Task | GitHub issue | GitHub Issues |
| Release | `vX.Y.Z` | GitHub Milestones (plan), Releases and tags (fact) |

Rules for agents:

- New or changed behaviour starts as an OpenSpec change with status `proposed`. Only the maintainer moves it to `approved`.
- Reference requirements and designs by ID. Do not restate requirement text as a second registry. In code and tests, tag implementations with OpenFastTrace markers such as `[impl->req~LW-FR-EDT-006~1]` once the requirement exists as a template file.
- Never raise a requirement status above `proposed`.
- "Ready for dev" in Figma is set by an agent only after the maintainer's explicit yes for that frame in chat. Without that yes, do not set or clear any Dev Mode status. Mirror an approved status in `docs/design/index.yaml`.
- Figma writes of any kind (renames, frames, Dev resources) need the maintainer's explicit approval.
- When a pull request implements a design, set its index status to `implemented` in the same pull request.
- After editing `docs/design/index.yaml` or a proposal's Traceability section, run `bun run plan:next` and commit `docs/plan/NEXT.md`. CI runs `bun run check:plan`.
- Releases, tags and published release notes are made by a person.

## Scope
- Change only the paths named in the task. Shared files (schema/, scripts/, CI, lockfiles, deploy/) are out of scope unless the task names them.
- If a check can only pass by editing out-of-scope files, stop and report instead of editing.
- Report every changed file outside the named paths in the final summary.

Project rules live in [`.cursor/rules/`](.cursor/rules/).
