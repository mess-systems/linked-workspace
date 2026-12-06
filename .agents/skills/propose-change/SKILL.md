---
name: propose-change
description: Drafts up to three OpenSpec change proposals for linked-workspace without writing design, tasks, specs or code. Use when a task says "propose a change", "propose ideas", "draft a proposal", or "suggest what to build next". Creates proposal.md only, validates with OpenSpec, and hands drafts to the maintainer. Not for implementing (use implement-change) or for adding a dependency (use add-dependency).
license: AGPL-3.0-only
---

# Propose a change

Input: a short brief (bug, gap, feedback, or "what should we build next"). Produces draft OpenSpec changes only. Never produces code.

OpenSpec CLI in this repository: `@fission-ai/openspec@2.3.0` (see `openspec/README.md`). Run it from outside the repository root (or from a global install). `npx` inside this workspace fails on the `overrides` field. Confirmed commands: `openspec new change`, `openspec instructions proposal`, `openspec validate`. Pin the package version on every `npx` call.

## 1. Preflight

1. If `AGENTS.local.md` exists, read it (private machine notes; never copy values from it into the repository).
2. `git fetch origin`. Work on a docs branch from the fresh tip when the task asks for commits: `git switch -c docs/<short-name> origin/main`.
3. Read `docs/plan/NEXT.md`, `openspec/config.yaml`, and ADR-016 (`docs/adr/ADR-016-requirements-design-spec-workflow.md`).

## 2. Deduplicate before you propose

Read all three, then skip anything already covered:

1. `openspec/specs/` (accepted behaviour).
2. Open directories under `openspec/changes/` (proposed or in flight).
3. Open GitHub issues (`gh issue list --state open`).

Name every requirement id (`LW-FR-...`, `LW-NFR-...`) and every design id (`LW-UI-...` from `docs/design/index.yaml`) the idea touches. If none apply, write `none` on that Traceability line.

## 3. Ground and size (at most three ideas)

Each idea needs a real ground: a bug, a failing or missing test, a requirement gap, a Figma frame without implementation, or user feedback given in the task. If there is no such ground, say so in one line and stop for that idea.

For every idea you keep:

- One before / after sentence (what the user can do today, what they can do after).
- Size estimate: S, M or L.
- A kebab-case change id in the existing style: `lw-chg-<n>-<short-slug>`. Pick the next free number by looking at `openspec/changes/`.

Propose at most three ideas per run.

## 4. Create the draft (proposal only)

For each idea, in order:

1. Create the change directory (metadata only):

```bash
# from outside the repository root, or with a global openspec
npx @fission-ai/openspec@2.3.0 new change "<change-id>"
```

That writes `openspec/changes/<change-id>/.openspec.yaml`. Do not pass flags that scaffold other artifacts.

2. Fetch how to write the proposal, then follow it. Do not restate the OpenSpec template in your report:

```bash
npx @fission-ai/openspec@2.3.0 instructions proposal --change "<change-id>"
```

3. Write only `openspec/changes/<change-id>/proposal.md` with Why, What Changes, Impact, and a `## Traceability` section that matches `openspec/config.yaml`:

- Status: `proposed` (never raise it yourself)
- Requirements: ids or `none`
- Design: `LW-UI-...` ids or `none`
- Milestone: when known, else `none`
- Issues: when known, else `none`

Include the before / after sentence and the size (S, M or L) in Why or What Changes.

4. Do **not** create `design.md`, `tasks.md`, delta specs under `specs/`, or any code. Those come after the maintainer approves. Do not run `/opsx:propose` or any workflow that generates the full artifact set.

## 5. Validate

For each draft:

```bash
npx @fission-ai/openspec@2.3.0 validate "<change-id>" --strict
```

Fix structural problems in `proposal.md` or `.openspec.yaml` until this passes. Do not add `tasks.md` or specs just to silence a warning.

Proposal-only changes with Traceability Status `proposed` are skipped by `bun run check:acceptance` (see `scripts/check-acceptance.ts`). Specs belong after approval.

## 6. Hand off (do not publish)

1. Do not push and do not open a pull request unless a later task says so.
2. Hand the draft paths, the before / after lines, sizes, requirement and design ids, and the validate results to the maintainer.
3. Under ADR-016, approval of a proposal is the merge of its pull request. Only the maintainer moves Status from `proposed`.
4. When something went wrong during the run, finish with the `batch-retro` skill.
