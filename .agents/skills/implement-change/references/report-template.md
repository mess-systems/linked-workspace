# Report template

The report is the pull request body. Copy [`.github/pull_request_template.md`](../../../../.github/pull_request_template.md), fill every section, and use the result in three places: `AGENT-REPORT-<change>.md` in the repository root (gitignored, not committed), the pull request body, and the final reply.

Sections, in order:

1. **Change**: issue, OpenSpec change, requirement ids, design frame ids, milestone, the label to apply.
2. **How to verify**: the review stand command, extra setup, and one entry per acceptance scenario `<change>/AC-n` with steps, expected result, the automated test that carries the id, and an unticked checkbox.
3. **Screens**: one e2e screenshot per viewport (1280x720, 1024x640, 1280x557) next to the Figma frame link, plus themes and languages checked.
4. **Checks run**: ticked only for commands you actually ran and that were green.
5. **Deviations from the spec**: each difference and why. Write "None" when there are none.
6. **Known limitations and follow-ups**: unverified items, open questions from `design.md` that stayed open, issues to file.
7. **Calibrated thresholds**: each changed threshold with its evidence commit, or "none".
8. **Friction log**: one row per detour of the run, or "none" (see below).
9. **Implementation items**: the table below.

| Item | Commit | Tests (unit / e2e, what was added) | Status (done / partial / blocked) | Notes (decisions, frames used, what remains) |
|---|---|---|---|---|

## Friction log

One row per detour: what broke, the time it cost, the cause, and the guardrail that would have prevented it (a check, a skill or template rule, or an `AGENTS.md` line, strongest first). Example row: `test helper killed the launcher and the server kept running | 40 min | the pid was the launcher's, not the server's | a run that leaves a process behind fails`. Write "none" when the run had no detours.

The log describes what happened. It holds no raw agent logs, transcripts, tokens, hosts or machine paths. Raw logs are not stored or published. The retro (`batch-retro`) turns each row into a guardrail here or a lesson in the factory.

Rules:

- `done` only when the acceptance criteria are met and both `bun run verify` and `bun run test:e2e` are green. The table matches your todo list: an open todo is not `done`.
- Anything unverified is `partial`, with the reason.
- `blocked` needs a short cause and what would unblock it. Continue with the next item when one is blocked.
- Never tick a scenario checkbox. Merging by the maintainer is the acceptance.
- Never invent a scenario or a behavior that the spec does not state; a gap is an open question.
- List every file changed outside the paths the task named.
- `bun tools/pipeline-checks/bin/pipeline-checks.ts report <file>` validates the form of this report.
- End with the exact branch name and last commit hash, and whether anything was pushed.
