# Tasks

Depends on: `lw-chg-010-stable-ids-structured-errors`, `lw-chg-012-one-write-path`, `lw-chg-013-mcp-lifecycle-and-full-snapshot`. Start only when these are on `origin/main`.

## 1. Implementation

- [ ] 1.1 Proposal `kind`, `model_create` and `canvas_import` tools, schema update (verified by AC-1, AC-4, AC-5 and AC-9)
- [ ] 1.2 Accept and reject through the lw-chg-012 write path (verified by AC-2, AC-3, AC-6 and AC-7)
- [ ] 1.3 Review panel for both kinds per LW-UI-024, three locales, e2e at three viewports (verified by AC-8)
- [ ] 1.4 Template instantiate by an agent principal becomes a proposal

## 2. Tests

- [ ] 2.1 Every scenario AC-1 to AC-9 has a test whose title carries `[lw-chg-014-new-model-and-import-proposals/AC-n]`; UI scenarios are Playwright e2e

## 3. Close out

- [ ] 3.1 Pull request description lists every scenario with steps, expected result and test title
- [ ] 3.2 Mark the change done and regenerate `docs/plan/NEXT.md` after merge
- [ ] 3.3 Update the coverage rows of the requirements in mess-systems/requirements
