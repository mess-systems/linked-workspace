---
name: batch-retro
description: Turns what went wrong in an agent run into a lasting repository fix. Use at the end of every agent session, batch, pull request or failed CI run, and when a maintainer says the same mistake happened again. Produces one small pull request that adds or edits a skill, an AGENTS.md rule, or a CI check, instead of relying on a longer prompt next time.
license: AGPL-3.0-only
---

# Retro after an agent run

The per-task prompt stays short ("take issue #N and follow AGENTS.md"). Anything that must not be forgotten belongs in the repository. This skill moves lessons there.

## 1. Collect

Read what actually happened: the run report, the pull request review comments, the CI logs, and `git log` of the branch. List each problem as one line:

`what happened | where (commit, file, run) | cost (rework, red CI, rejected review)`

Skip noise. A problem is a deviation from what the maintainer wanted, a repeated mistake, or a check that failed late.

## 2. Classify each problem and pick the strongest fix

| Kind | Fix | Where |
|---|---|---|
| A tool can detect it (format, forbidden string, lockfile, missing file, stale generated file) | a CI check or a test | `scripts/`, `bun run test`, `.github/workflows/ci.yml` |
| The agent lacked a step or order for a recurring task | edit the skill for that task | `.agents/skills/<name>/SKILL.md` |
| Needed in nearly every task, short | one line in `AGENTS.md` | `AGENTS.md` |
| The spec or design was unclear or missing | an issue or an OpenSpec change (status `proposed`) | issue, `openspec/changes/` |
| One-off, will not recur | nothing | |

Prefer the first row. Keep `AGENTS.md` short: it is loaded in every task. Put long procedures in skills, which load on demand.

## 3. Write the fix

- One pull request per fix, small, English, signed off, branch `docs/retro-<topic>` or `chore/retro-<topic>`.
- The description holds: the problem line, the evidence (run, commit or review link), the fix, and how you know it would have caught the problem (for a check: the failing case you tried).
- New checks start with a failing test or fixture, then the check. Keep CI changes minimal (one step).
- New skills follow `.agents/README.md`: one job each, `name` equals the folder, imperative steps, under 500 lines.
- Never put private values in the repository: hostnames, addresses, paths on a machine, secret locations, names of employers or other organisations, personal data. Those go in the developer's own `AGENTS.local.md`. Run `bash scripts/check-forbidden.sh` before you push.
- Do not paste conversation transcripts or reports into the repository.

## 4. Hand over

Do not merge. Report to the maintainer: the table from step 1, the chosen fix per row, and the pull request link. Approval statuses, Figma statuses and releases remain the maintainer's.
