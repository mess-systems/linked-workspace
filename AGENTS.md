# Agent and contributor notes

This repository is **linked-workspace** from mess.systems: a live collaborative canvas, `.archjson` models, a Markdown wiki, headless PNG and Markdown export, compose import, and an optional diagram agent. One Bun process, default port `8080`. The shipped demo target is `demo` (fictional mess.systems workspace). See [README.md](README.md).

## Commands

```bash
bun install
bun dev                   # one-command dev (watch) at http://localhost:8080/
bun run start             # workspace UI at http://localhost:8080/
bun run start -- --target demo
./demo.sh                 # validate, render, short-lived server, tests
bun run verify            # boundaries + lint + build + test + render:fixture
bun run lint
bun run check:all         # forbidden (both scanners), lockfile, acceptance, archive, plan, skills, thresholds, boundaries
bun run test
bun run check:boundaries
bun run check:archive     # done OpenSpec changes must be under openspec/changes/archive/
bun run build
bun run preview            # review stand: build + fixture data, foreground, http://127.0.0.1:8180/ (PORT=... to change)
bun run check:acceptance  # AC ids in OpenSpec changes (skips proposal-only status proposed)
bun run plan:next          # regenerate docs/plan/NEXT.md

bun run validate:archjson -- --target demo mess-systems.archjson
bun run render:fixture    # tools/out/render-fixture/fixture.png
bun run export:markdown -- --input tools/fixtures/arch-diagram/sample.archjson --out /tmp/diagram.md
bun run export:diagram-doc -- --input tools/fixtures/workspace/archjson/mess-systems.archjson --out /tmp/diagram.md
bun run import:compose -- --file tools/fixtures/compose/sample-compose.yml --name sample

# The CLI binary name is mess-arch (same entry as bun run cli / bun run mess-arch):
#   bun run mess-arch -- validate:archjson --target demo mess-systems.archjson
```

The diagram agent is off unless you set `AGENT_BASE_URL`, `AGENT_API_KEY` and `AGENT_MODEL` to an OpenAI-compatible API that you control. Example: `https://llm.example.com/v1`. Do not put provider keys or internal hostnames in the repository.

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
- Do not pipe a long command into `tail` or `head`. Run it as `bun tools/pipeline-checks/bin/pipeline-checks.ts logged <name> -- <command>`: it saves the full log in `.pipeline-logs/` and prints a short tail.
- A number that a test compares against carries `// @threshold min` or `// @threshold max`. It changes only in its own commit with a `Threshold-Evidence:` trailer, never to turn a red run green (skill `implement-change`, section Thresholds).
- `tools/pipeline-checks/`, `pipeline/` and the factory skills come from [mess-systems/app-factory](https://github.com/mess-systems/app-factory) (`.copier-answers.yml`). Project settings of the checks live in `pipeline/forbidden.json`. Change the rest in the factory and take it with `copier update`; decision: [ADR-021](docs/adr/ADR-021-adopt-app-factory-template.md).
- Never print or store tokens, keys or passwords in code, logs, reports, commits or test snapshots.
- User-visible UI follows the checklist in `.agents/skills/implement-change/references/ui-checklist.md`: plain-language text, strings in all three locales through the i18n catalogs, colours from tokens, no native `alert`/`confirm`/`prompt`, keyboard access, `data-testid`, e2e through `forEachViewport`.
- A test run does not change tracked files. Tests write to an ignored folder; stored files (screenshots in `docs/`, golden images) change only through an explicit script. `bun run check:clean-tree` after the tests fails when a run left a change.

### Runtime, canvas and agent guardrails

- Read the model room-first: any MCP, REST or proposal code that reads a model uses `readCurrentModel`, preferring the live Yjs room over the file on disk so diffs and previews never compare against a stale disk copy.
- Propagate the active `viewId` across incremental agent tools (`apply_operations`, `syncViewEdges`, `render_diagram_png`) from the editor context; fall back to the default view only when no view is active, and cover models with at least two views in tests.
- Automatically sync `viewEdges` on a view whenever both endpoints of a relation are placed on it; tests assert what is drawn on the view, not only what is in the model.
- UI state transitions that change what the canvas shows (proposal preview enter/exit, view switch, lens) must update the render spec, trigger a canvas re-render, and call `fitView` (setting a dirty flag alone is not enough).
- Canvas z-order invariant: paint `GROUPING` containers first, then edges, then the remaining nodes; golden renders include a relation between two nodes inside a container.
- Enforce i18n completeness across all locale catalogs (`en`, `ru`, `zh-CN`) so no UI surface (including new proposal operation types) can show a raw key.
- Agent tools mutate state incrementally on the server (`apply_operations`, then `write_current_project`) rather than regenerating the full `.archjson`; tool input schemas state exact formats (`UPPER_SNAKE_CASE` type ids, `set` shape) and point to `describe_type`.
- When adding or changing MCP tools, update `docs/agents.md` and hardcoded tool-list assertions in tests in the same commit.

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
- A change that is merge-ready is archived in the same pull request: set `Status` to `done`, run `npx @fission-ai/openspec@2.3.0 archive <id> --yes`, then `bun run plan:next`. CI fails if a done change is still under `openspec/changes/`.
- Reference requirements and designs by ID. Do not restate requirement text as a second registry. In code and tests, tag implementations with OpenFastTrace markers such as `[impl->req~LW-FR-EDT-006~1]` once the requirement exists as a template file.
- Never raise a requirement status above `proposed`.
- "Ready for dev" in Figma is set by an agent only after the maintainer's explicit yes for that frame in chat. Without that yes, do not set or clear any Dev Mode status. Mirror an approved status in `docs/design/index.yaml`.
- Figma writes of any kind (renames, frames, Dev resources) need the maintainer's explicit approval.
- When a pull request implements a design, set its index status to `implemented` in the same pull request.
- After editing `docs/design/index.yaml` or a proposal's Traceability section, run `bun run plan:next` and commit `docs/plan/NEXT.md`. CI runs `bun run check:plan`.
- Releases, tags and published release notes are made by a person.
- Dependencies change only through the `add-dependency` skill. `bun.lock` must resolve only from the public registry; CI runs `bun run check:lockfile`.
- Decisions that the change does not settle go into `DECISIONS-NIGHT.md` (what, why, how to revert). A lasting decision becomes an ADR.
- Push and open a pull request only when the task says so, and only after `bun run verify` and `bun run test:e2e` are green. Never force-push, never merge, never rewrite history that was pushed.
- A check that fails is fixed at its cause. Do not weaken, skip or delete a test to get green.

## Acceptance and releases

Details: [`docs/acceptance-and-release.md`](docs/acceptance-and-release.md), decision record [ADR-018](docs/adr/ADR-018-acceptance-and-release-notes.md).

- Every OpenSpec change states acceptance scenarios in user terms with stable ids (`#### Scenario: AC-1 ...` with WHEN and THEN). Tests carry `[<change>/AC-n]` in their titles.
- The pull request body follows [`.github/pull_request_template.md`](.github/pull_request_template.md), and your final report is that same body. Fill every section. Leave the scenario checkboxes unticked.
- The maintainer starts the review stand with `bun run preview` and walks through the scenarios. **Merging the pull request is the acceptance.** There is no other sign-off step.
- Every pull request carries one type label (`feature`, `fix`, `docs`, `ci`, `chore`), the milestone, and requirement ids in the body (`Requirements: LW-FR-...`). Release notes are grouped by them. Do not create labels or milestones yourself; ask.
- Every pull request that implements a GitHub issue names it with `Closes #N` (not `Refs #N`).
- Do not invent behavior that a scenario does not state. A gap is an open question in `design.md`.

## Skills and local notes

The prompt for a task is short: "take issue #N and follow AGENTS.md". The procedures live in the repository, not in a private prompt. Layout and sources: [`.agents/README.md`](.agents/README.md).

| When | Read |
|---|---|
| Proposing ideas or drafting an OpenSpec change | [`.agents/skills/propose-change/SKILL.md`](.agents/skills/propose-change/SKILL.md) |
| Implementing an issue or a change | [`.agents/skills/implement-change/SKILL.md`](.agents/skills/implement-change/SKILL.md) |
| Adding, removing or upgrading a package, or touching `bun.lock` | [`.agents/skills/add-dependency/SKILL.md`](.agents/skills/add-dependency/SKILL.md) |
| Writing browser end-to-end tests, test hooks, canvas or DPR checks | [`.agents/skills/e2e-browser-testing/SKILL.md`](.agents/skills/e2e-browser-testing/SKILL.md) |
| Implementing or polishing UI that has a Figma frame | [`.agents/skills/visual-check-against-frame/SKILL.md`](.agents/skills/visual-check-against-frame/SKILL.md) |
| After every agent run that had problems | [`.agents/skills/batch-retro/SKILL.md`](.agents/skills/batch-retro/SKILL.md) |

Retro rule: when a run goes wrong, the fix is a guardrail, strongest first: an automated check, then a skill or template rule, then a line here, through a small pull request. Do not rely on a longer prompt next time. Generic fixes go to the factory with a `LESSONS.md` entry; project-specific ones stay here. The report's Friction log feeds the retro.

Local notes: if `AGENTS.local.md` exists in the repository root, read it at the start of a task. It is gitignored and holds one developer's environment (registry mirror, secret manager, ports, machine notes). Template: [`AGENTS.local.example.md`](AGENTS.local.example.md). Never copy values from it into tracked files.

## Scope
- Change only the paths named in the task. Shared files (schema/, scripts/, CI, lockfiles, deploy/) are out of scope unless the task names them.
- If a check can only pass by editing out-of-scope files, stop and report instead of editing.
- Report every changed file outside the named paths in the final summary.

Project rules live in [`.cursor/rules/`](.cursor/rules/).
