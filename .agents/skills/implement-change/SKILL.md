---
name: implement-change
description: Implements one approved OpenSpec change for linked-workspace from a GitHub issue. Use when a task says "take issue #N", "implement lw-chg-...", or "pick the next item", and when starting any feature or UI work that has an issue. Covers the gate in docs/plan/NEXT.md, the reading order, branch, commits, checks, pull request and the final report. Not for adding a dependency (use add-dependency) or for checking a screen against Figma (use visual-check-against-frame).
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

## 2. Gate (stop when it fails)

Start coding only when the change is listed under **Ready to implement** and the issue number is in its `proposal.md` Traceability.

If it is under **Blocked**, stop and report the blockers exactly as `NEXT.md` prints them. Do not fix a blocker yourself:

- Never change an approval status: OpenSpec `proposed` to `approved`, requirement status, Figma "Ready for dev", `figma_dev_status` in `docs/design/index.yaml`. The maintainer says yes in chat or by merging; only then is it recorded.
- Never edit `docs/plan/NEXT.md` by hand. Run `bun run plan:next`.

## 3. Read, in this order

1. The issue.
2. `openspec/changes/<name>/`: `proposal.md`, `design.md`, `tasks.md`, delta specs under `specs/`.
3. The requirement IDs it names (mess-systems/requirements). Reference them by ID; do not restate their text.
4. The design IDs it names (`LW-UI-NNN`) through `docs/design/index.yaml`. For UI work, follow the `visual-check-against-frame` skill.
5. `DECISIONS-NIGHT.md` and `docs/adr/` for decisions that already apply. Do not reopen accepted decisions.

## 4. Work

- Do the tasks of `tasks.md` in order. One commit per task item. Commit style `feat(ui): ...`, `fix(...)`, `test(...)`, `docs(...)`, `chore(...)`, in English, body names the item or `Refs #N`, signed off (`git commit -s`, with your own git identity).
- Never rewrite history that was pushed (no amend, rebase or force-push).
- Change only the paths the change names. Shared files (`schemas/`, `scripts/`, CI, lockfiles, `deploy/`) are out of scope unless the task names them. If a check can only pass by editing out-of-scope files, stop and report.
- Decisions the spec does not cover go into `DECISIONS-NIGHT.md`: what was decided, why, how to revert. Continue the numbering.
- No new dependency without the `add-dependency` skill and a decision entry. No canvas library (React Flow or similar).
- Check the UI rules in [references/ui-checklist.md](references/ui-checklist.md) for every user-visible change.
- Tag implementations with OpenFastTrace markers (`[impl->req~LW-FR-...~1]`) once the requirement exists as a template file.

## 5. Check after every item

Both must be green before the next item:

```bash
bun run verify        # boundaries, build, unit tests, render fixture
bun run test:e2e      # Playwright, builds with the test hook
```

Before the pull request also run `bun run check:plan`, `bash scripts/check-forbidden.sh`, and `bun run check:lockfile` when dependencies changed. At the end run `bun run build` and confirm the production bundle has no `__lw*` test hook except `__lwCanvasSynced`.

A failing existing test is fixed at its cause. Never weaken, skip or delete it. A failure you cannot explain or fix is `blocked` in the report, not hidden.

## 6. Close out

1. Tick finished items in `tasks.md`.
2. If the work implements a design frame, set its `status` to `implemented` in `docs/design/index.yaml` with evidence (test or source paths), run `bun run plan:next`, and commit `docs/plan/NEXT.md`. Leave `figma_dev_status` alone.
3. Do not change the change's own `Status` line. If it should move to `in-progress` or `done`, say so in the pull request.
4. Push and open a pull request only when the task asks. Normal push, no force. Title and body in English; link the issue (`Refs #N`, or `Closes #N` only when the change is fully done); list files changed outside the named paths. Wait for CI. Never merge.
5. Report with the table in [references/report-template.md](references/report-template.md). Do not commit the report. Never print tokens or keys in logs, reports or snapshots.
6. When something went wrong during the run, finish with the `batch-retro` skill.
