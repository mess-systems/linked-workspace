---
name: batch-retro
description: Turns what went wrong in an agent run into a lasting guardrail. Use at the end of every agent session, batch, pull request or failed CI run, and when a maintainer says the same mistake happened again. Classifies each problem, picks the strongest possible guardrail (automated check, then skill or template rule, then an AGENTS.md line), writes the action item, and produces small pull requests instead of a longer prompt.
---

# Retro after an agent run

The per-task prompt stays short ("take issue #N and follow AGENTS.md"). Anything that must not be forgotten belongs in the repository or in the factory it came from. This skill moves lessons there. The rule behind it is ADR-001 of the factory repository: every lesson is promoted to the strongest guardrail that is possible.

## 1. Collect

Read what actually happened: the run report with its Friction log (each row is a candidate lesson), the pull request review comments, the CI logs, and `git log` of the branch. List each problem as one line:

`what happened | where (commit, file, run) | cost (rework, red CI, rejected review)`

Skip noise. A problem is a deviation from what the maintainer wanted, a repeated mistake, or a check that failed late.

## 2. Pick the strongest guardrail for each problem

| Level | Kind of guardrail | Use it when | Where it lives |
|---|---|---|---|
| 1 | Automated check | a tool can detect it: a pattern, a lockfile, a missing file, a stale generated file, a lint rule, a diff rule | `tools/pipeline-checks`, lint rules, CI |
| 2 | Template or skill rule | the agent lacked a step or an order for a recurring task, or the knowledge is about an environment | a skill, or a field in a template that cannot be skipped (pull request template, prompt template) |
| 3 | One line in `AGENTS.md` | needed in nearly every task, and short | `AGENTS.md` |
| none | Nothing | one-off, will not recur | |

Start at level 1. Move down only when the higher level is not possible, and write down why ("Why not higher"). A rule at level 2 or 3 that could have been a check is a defect of the retro.

## 3. Write the action item

A lesson without an action item is a draft. Each item has:

- a verb and a result ("Add a check that fails when ..."),
- a narrow scope (one check, one skill, one template),
- a done criterion that someone else can verify ("the check fails on the fixture that reproduces the problem"),
- a priority: P0 or P1 when users or the maintainer saw the problem, P2 otherwise,
- an owner.

## 4. Decide where the fix belongs

- Generic (any project of the factory would hit it): the fix is a pull request to the factory repository: a new or changed check in `tools/pipeline-checks` with a failing test first, or an edit to a skill or template, plus an entry in `LESSONS.md` of the factory. Projects receive it with `copier update`.
- Specific to this project: the fix is a small pull request here (project check, `pipeline/forbidden.json` pattern, skill or `AGENTS.md` line) plus an entry in the project's `LESSONS.md`. Do not copy it into the factory.

## 5. Write the fix

- One pull request per fix, small, English, branch `docs/retro-<topic>` or `chore/retro-<topic>`.
- The description holds: the problem line, the evidence (run, commit or review link), the fix, and how you know it would have caught the problem (for a check: the failing case you tried).
- New checks start with a failing test or fixture, then the check. Keep CI changes minimal.
- Never put private values in the repository: hostnames, addresses, machine paths, secret locations, names of employers or other organisations, personal data. Those go in `AGENTS.local.md`. Run `bun run check:forbidden` before you push.
- Do not paste conversation transcripts or reports into the repository.

## 6. Hand over

Do not merge. Report to the maintainer: the table from step 1, the chosen level per row with the action item, and the pull request links. Approval statuses and releases remain the maintainer's.
