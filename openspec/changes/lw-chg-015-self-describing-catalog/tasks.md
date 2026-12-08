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
