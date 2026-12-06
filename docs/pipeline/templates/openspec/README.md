# OpenSpec change templates

Copy these four files into `openspec/changes/<change-name>/` (`spec.md` goes to `specs/<capability>/spec.md`).

Rules that `check:acceptance` and `check:plan` enforce:

- Every scenario heading is `#### Scenario: AC-<n> <title>` with a unique `n` inside the change.
- Every scenario has at least one `- **WHEN**` bullet and one `- **THEN**` bullet.
- A change has at least one scenario.
- `proposal.md` has a `## Traceability` section with `- Status:` (`proposed`, `approved`, `in-progress` or `done`). `docs/plan/NEXT.md` is generated from it.

Naming: `<prefix>-chg-NNN-<short-name>`. Approval is a separate pull request that changes only the status line.
