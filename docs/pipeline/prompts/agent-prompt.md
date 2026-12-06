# Prompt for the coding agent: implement <change-name>

Date: <YYYY-MM-DD>. For <agent name>, in the checkout of this repository.

Issue: <link>
Change: `openspec/changes/<change-name>` (status `approved`, listed under Ready to implement on current `main`).

Implement issue #<N> / `<change-name>`.

## How to work

Read `AGENTS.md`, then follow `.agents/skills/implement-change/SKILL.md`. Use `.agents/skills/add-dependency/SKILL.md` for any package or lockfile work. Do not restate those rules here. Repository language is English.

## Branch

`git fetch origin` and create `<type>/<change-name>` from the fresh tip of `origin/main`. Do not base this work on another feature branch, merged or not.

## Scope

Acceptance scenarios AC-1 to AC-<n> in `openspec/changes/<change-name>/specs/<capability>/spec.md`, together with `proposal.md`, `design.md` and `tasks.md`. Decisions already recorded (do not reopen them):

- <decision 1>
- <decision 2>
- Metric thresholds: the starting value from the spec stands until the first green run. Calibrate it in one separate commit with a `Threshold-Evidence:` trailer, and record the value in the report. Never change a threshold to turn a red run green.

## Run rules

- Keep your todo list current: one entry per `tasks.md` item, in progress when you start it, completed right after its commit and green checks. It must match the report table at the end.
- Never pipe a long run into `tail` or `head`. Run it with `bun tools/pipeline-checks/bin/pipeline-checks.ts logged <name> -- <command>` and read the log file it names.
- Run `bun run verify` and the end-to-end tests after every item. Fix failures at their cause; never weaken, skip or delete a test.
- Test data is English. Use documentation values only: example.com and the ranges 192.0.2.0/24, 198.51.100.0/24, 203.0.113.0/24.
- Test servers get a fresh temporary data and persistence directory per run and let the server pick its port (skill `e2e-browser-testing`, sections 6 and 7). Never point a test at a directory inside the repository.
- Initialise before use: declare state above the code that reads it, and run `bun run lint` (it fails on use before definition) after every item.

## Lockfile

Install only from the public registry, as in the `add-dependency` skill. `bun.lock` must contain no internal registry URLs. Run `bun run check:lockfile` when the lockfile changed.

## Checks, commits, report

Run `bun run check:all` before you finish. When the change is merge-ready, set `Status` to `done`, run `npx @fission-ai/openspec@2.3.0 archive <change-name> --yes` (add `--skip-specs` only when there is no capability delta), then `bun run plan:next`, and commit the result in this pull request. One commit per logical step. Do not push. Do not merge.

Write the report from `.agents/skills/implement-change/references/report-template.md` to `AGENT-REPORT-<change-name>.md` at the repository root (gitignored, not committed), fill its Friction log (every detour: what broke, time lost, cause, the guardrail that would prevent it, or "none"; no raw logs), then run `bun tools/pipeline-checks/bin/pipeline-checks.ts report AGENT-REPORT-<change-name>.md`. The How to verify command for the maintainer is `bun run preview`. Leave the scenario checkboxes unticked.
