# Report template

Write the report to a file in the repository root named `AGENT-REPORT-<change>.md` (it is gitignored by convention; do not commit it) and paste the same table in the final reply.

| Item | Commit | Tests (unit / e2e, what was added) | Status (done / partial / blocked) | Notes (decisions, frames used, what remains) |
|---|---|---|---|---|

Rules:

- `done` only when the acceptance criteria are met and both `bun run verify` and `bun run test:e2e` are green.
- Anything unverified is `partial`, with the reason.
- `blocked` needs a short cause and what would unblock it. Continue with the next item when one is blocked.
- List every file changed outside the paths the task named.
- End with the exact branch name and last commit hash, and whether anything was pushed.
