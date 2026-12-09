# Tasks

Depends on: `lw-chg-010-stable-ids-structured-errors`, `lw-chg-011-layout-validation-and-placement`. Start only when these are on `origin/main`.

## 1. Implementation

- [x] 1.1 Catalog metadata and property registry in `metamodel/` (verified by AC-1 and AC-4)
- [x] 1.2 `describe_type` and compact catalog in the snapshot, schema update (verified by AC-1 and AC-5)
- [x] 1.3 Registry validation in `canvas_act` (verified by AC-2)
- [x] 1.4 Default sizes in `place` and `auto_layout` (verified by AC-3)

## 2. Tests

- [x] 2.1 Every scenario AC-1 to AC-5 has a test whose title carries `[lw-chg-015-self-describing-catalog/AC-n]`; UI scenarios are Playwright e2e

## 3. Close out

- [ ] 3.1 Pull request description lists every scenario with steps, expected result and test title
- [ ] 3.2 Mark the change done and regenerate `docs/plan/NEXT.md` after merge
- [ ] 3.3 Update the coverage rows of the requirements in mess-systems/requirements

## 4. Merge order and post-merge integration plan (review Q-02/Q-04, plan only)

Recorded from the 2026-12-09 review; do not act on it here (maintainer merges).

- Merge order: `lw-chg-014` first, then `lw-chg-015`/`lw-chg-016`, then `lw-chg-017` (`lw-chg-002`, `lw-chg-009`, `lw-chg-019` are independent). `docs/agents.md` of lw-chg-017 documents `model_create`/`canvas_import`/`describe_type`/`GET /api/events`, so it must not merge before 014/015/016.
- DECISIONS-NIGHT entry numbers collide across the parallel branches (014=42, 015=43, 016=44, 017=45, 002=46, 009=47, 019=42, plus this plan's entries); renumber sequentially at merge in the merge order above.
- [ ] Post-merge integration: add `idempotencyKey` to `model_create` and `canvas_import` (016 scoped it to `canvas_act` only), with a same-key/same-body replay test and a same-key/different-body CONFLICT test.
