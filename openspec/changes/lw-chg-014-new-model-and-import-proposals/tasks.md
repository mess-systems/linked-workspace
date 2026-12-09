# Tasks

Depends on: `lw-chg-010-stable-ids-structured-errors`, `lw-chg-012-one-write-path`, `lw-chg-013-mcp-lifecycle-and-full-snapshot`. Start only when these are on `origin/main`.

## 1. Implementation

- [x] 1.1 Proposal `kind`, `model_create` and `canvas_import` tools, schema update (verified by AC-1, AC-4, AC-5 and AC-9)
- [x] 1.2 Accept and reject through the lw-chg-012 write path (verified by AC-2, AC-3, AC-6 and AC-7)
- [x] 1.3 Review panel for both kinds per LW-UI-024, three locales, e2e at three viewports (verified by AC-8)
- [x] 1.4 Template instantiate by an agent principal becomes a proposal

## 2. Tests

- [x] 2.1 Every scenario AC-1 to AC-9 has a test whose title carries `[lw-chg-014-new-model-and-import-proposals/AC-n]`; UI scenarios are Playwright e2e

## 3. Close out

- [ ] 3.1 Pull request description lists every scenario with steps, expected result and test title
- [ ] 3.2 Mark the change done and regenerate `docs/plan/NEXT.md` after merge
- [ ] 3.3 Update the coverage rows of the requirements in mess-systems/requirements

## 4. Merge order and post-merge integration plan (review Q-02/Q-04, plan only)

Recorded from the 2026-12-09 review; do not act on it here (maintainer merges).

- Merge order: `lw-chg-014` first, then `lw-chg-015`/`lw-chg-016`, then `lw-chg-017` (`lw-chg-002`, `lw-chg-009`, `lw-chg-019` are independent). `docs/agents.md` of lw-chg-017 documents `model_create`/`canvas_import`/`describe_type`/`GET /api/events`, so it must not merge before 014/015/016.
- DECISIONS-NIGHT entry numbers collide across the parallel branches (014=42, 015=43, 016=44, 017=45, 002=46, 009=47, 019=42, plus this plan's entries); renumber sequentially at merge in the merge order above.
- [ ] Post-merge integration: add `idempotencyKey` to `model_create` and `canvas_import` (016 scoped it to `canvas_act` only), with a same-key/same-body replay test and a same-key/different-body CONFLICT test.
