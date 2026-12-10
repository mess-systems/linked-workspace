---
name: implement-change
description: Implements one approved OpenSpec change for linked-workspace from a GitHub issue. Use when a task says "take issue #N", "implement lw-chg-...", or "pick the next item", and when starting any feature or UI work that has an issue. Covers the gate in docs/plan/NEXT.md, the reading order, branch, commits, acceptance-scenario tests, checks, the pull request template and the final report. Not for adding a dependency (use add-dependency) or for checking a screen against Figma (use visual-check-against-frame). Browser test rules are in e2e-browser-testing.
license: AGPL-3.0-only
---

# Implement a change

Input: an issue number (or a change name). Nothing else is needed; the repository carries the context.

## 1. Preflight

1. If `AGENTS.local.md` exists, read it (private machine notes; never copy values from it into the repository).
2. `git fetch origin`, then branch from the fresh tip: `git switch -c <type>/<change-name> origin/main`.
   - Never base work on a diverged or unmerged feature branch.
   - Leave untracked reports and e2e artifacts alone. Do not delete files you did not create. Never use `reset --hard` or `checkout --` to discard work.
3. Open `docs/plan/NEXT.md`.
4. Make your todo list from `tasks.md`, one entry per item. Keep it current (see section 5).

## 2. Gate (stop when it fails)

Start coding only when the change is listed under **Ready to implement** and the issue number is in its `proposal.md` Traceability.

If it is under **Blocked**, stop and report the blockers exactly as `NEXT.md` prints them. Do not fix a blocker yourself:

- Never change an approval status: OpenSpec `proposed` to `approved`, requirement status, Figma "Ready for dev", `figma_dev_status` in `docs/design/index.yaml`. The maintainer says yes in chat or by merging; only then is it recorded.
- Never edit `docs/plan/NEXT.md` by hand. Run `bun run plan:next`.

## 3. Read, in this order

1. The issue.
2. `openspec/changes/<name>/`: `proposal.md`, `design.md`, `tasks.md`, delta specs under `specs/`.
   Note the acceptance scenarios (`#### Scenario: AC-n ...`) in the delta specs. They are the acceptance criteria and the structure of your report. Open questions in `design.md` are not decisions: do not invent answers, list them as limitations.
3. The requirement IDs it names (mess-systems/requirements). Reference them by ID; do not restate their text.
4. The design IDs it names (`LW-UI-NNN`) through `docs/design/index.yaml`. For UI work, follow the `visual-check-against-frame` skill.
5. `DECISIONS-NIGHT.md` and `docs/adr/` for decisions that already apply. Do not reopen accepted decisions.

## 4. Work

- Do the tasks of `tasks.md` in order. One commit per task item. Commit style `feat(ui): ...`, `fix(...)`, `test(...)`, `docs(...)`, `chore(...)`, in English, body names the item or `Closes #N`, signed off (`git commit -s`, with your own git identity).
- Never rewrite history that was pushed (no amend, rebase or force-push).
- Change only the paths the change names. Shared files (`schemas/`, `scripts/`, CI, lockfiles, `deploy/`) are out of scope unless the task names them. If a check can only pass by editing out-of-scope files, stop and report.
- Decisions the spec does not cover go into `DECISIONS-NIGHT.md`: what was decided, why, how to revert. Continue the numbering.
- No new dependency without the `add-dependency` skill and a decision entry. No canvas library (React Flow or similar).
- Check the UI rules in [references/ui-checklist.md](references/ui-checklist.md) for every user-visible change.
- Every acceptance scenario `AC-n` gets a test (unit or e2e) whose title starts with `[<change-name>/AC-n]`. A scenario that cannot be automated is listed as manual only in the report. Run `bun run check:acceptance` to validate the ids.
- Tag implementations with OpenFastTrace markers (`[impl->req~LW-FR-...~1]`) once the requirement exists as a template file.
- Test data is English, except in the i18n tests that need Russian or Chinese strings. Examples use documentation values: `example.com` and the RFC 5737 ranges 192.0.2.0/24, 198.51.100.0/24, 203.0.113.0/24. The only private ranges allowed are the example address plan of the cloud template and its CIDR validator.
- Initialise before use. Declare every `let` and `const` above the first function call that can read it. `bun run lint` (rule `no-use-before-define`) and `bun run build` catch this; run them after each item. When a reference inside a callback is safe, say why in an `eslint-disable-next-line ... -- reason` comment.

## 5. Check after every item, and keep the todo list current

Both must be green before the next item:

```bash
bun run verify        # boundaries, lint, build, unit tests, render fixture
bun run test:e2e      # Playwright, builds with the test hook
```

- Mark an item in progress when you start it and completed right after its commit and green checks. The list must match your report table when you finish.
- Never pipe a long command into `tail` or `head`: the part you need is the part that gets cut. Run it as `bun tools/pipeline-checks/bin/pipeline-checks.ts logged <name> -- <command>`. It prints a short tail, the exit code and the path of the full log in `.pipeline-logs/` (gitignored). Read that file.

Before the pull request run `bun run check:all` (forbidden content in both scanners, lockfile, acceptance ids, plan, skills, thresholds, boundaries). At the end run `bun run build` and confirm the production bundle has no `__lw*` test hook except `__lwCanvasSynced`.

  ```bash
  bun tools/pipeline-checks/bin/pipeline-checks.ts logged e2e -- bun run test:e2e
  ```

  It prints a short tail, the exit code and the path of the full log in `.pipeline-logs/` (gitignored).
- A failing existing test is fixed at its cause. Never weaken, skip or delete it. A failure you cannot explain or fix is `blocked` in the report, not hidden.

Before the pull request also run `bun run check:all` and record its exit code in the report (a subset of checks claimed green is not acceptance). When a test failure is claimed to be a pre-existing flake, reproduce it standalone on the tip AND on main with no other stands running before accepting or rejecting the claim.
Mutation checks: mutate the source, RUN THE BUILD, run the test, restore, build again - a direct
`bunx playwright test` serves the stale bundle and will hide the mutation. Run whole spec files
for mutation/verification; `-g` can filter out intra-spec prerequisites and match other changes'
AC ids. Before a full e2e run stop your own dev/teaching stands (their ports collide with e2e
fixtures); never kill processes you did not start. Merge only the exact head whose gates you
verified green, and record that head in the report.
Then run the coverage gate scoped to your change: `bun tools/pipeline-checks/bin/pipeline-checks.ts coverage --change <change-name>`; every acceptance id needs a test titled `[<change-name>/AC-n]` or a manual-only declaration in tasks.md.

## 6. Thresholds

A number that a test compares against (a sharpness ratio, a size budget, a timing limit) carries the marker `// @threshold min` or `// @threshold max`.

- Never move a threshold to turn a red run green. Find why the value is off.
- A threshold changes only in its own commit, after a green run, with the trailer `Threshold-Evidence: <run or log reference and the measured value>`. Weakening a check needs `Threshold-Weakening: <reason>` as well. `bun run check:thresholds` enforces both, and CODEOWNERS adds a human review.
- A starting value from the spec stays as written until the first green run. Then calibrate in one separate commit and record the value in the report.

## 7. Close out

1. Tick finished items in `tasks.md`.
2. If the work implements a design frame, set its `status` to `implemented` in `docs/design/index.yaml` with evidence (test or source paths). Leave `figma_dev_status` alone.
3. When the change is merge-ready, set its `Status` to `done` in `proposal.md`, archive it, and regenerate the plan, in this pull request:

   ```bash
   # from outside the repository root, or with a global openspec (`npx` inside a workspace can fail on the `overrides` field)
   npx @fission-ai/openspec@2.3.0 archive <change-id> --yes
   bun run plan:next
   ```

   Add `--skip-specs` only when the change has no capability delta (tooling or documentation only). The command moves `openspec/changes/<change-id>/` to `openspec/changes/archive/YYYY-MM-DD-<change-id>/` (the date is the day of the archive) and, unless `--skip-specs` or there were no deltas, merges those deltas into `openspec/specs/<capability>/spec.md`. `--yes` skips the confirmation prompt that appears when specs will be updated. The CLI does not itself require `Status: done`. Commit the moved change, the updated specs and `docs/plan/NEXT.md` together. Do not leave a done change under `openspec/changes/`: `bun run check:archive` will fail.
4. Fill in the pull request body from [`.github/pull_request_template.md`](../../../.github/pull_request_template.md), completely: ids, the one command that starts the review stand (`bun run preview`), steps and expected result for every `AC-n`, screenshots per viewport next to the Figma frame link, deviations from the spec with the reason, known limitations. Leave the scenario checkboxes unticked; the maintainer ticks them. Ask for one type label (`feature`, `fix`, `docs`, `ci`, `chore`) and the milestone in the report; do not create labels.
5. Push and open the pull request only when the task asks. Normal push, no force. Title and body in English; link the issue with `Closes #N`; list files changed outside the named paths. Wait for CI. Never merge: the maintainer's merge is the acceptance of the scenarios.
6. The final report is that same filled-in body. Follow [references/report-template.md](references/report-template.md), write it to `AGENT-REPORT-<change>.md` (not committed), check its form with `bun tools/pipeline-checks/bin/pipeline-checks.ts report AGENT-REPORT-<change>.md`, and paste it in the final reply. Never print tokens or keys in logs, reports or snapshots.
7. Fill the Friction log of the report: every detour of the run, with what broke, the time lost, the cause and the guardrail that would have prevented it. Write "none" when the run had no detours. Do not attach or paste raw agent logs.
8. When something went wrong during the run, finish with the `batch-retro` skill.
