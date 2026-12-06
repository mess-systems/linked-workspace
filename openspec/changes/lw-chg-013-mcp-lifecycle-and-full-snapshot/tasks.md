# Tasks

Depends on: `lw-chg-010-stable-ids-structured-errors`. Start only when these are on `origin/main`.

## 1. Implementation

- [x] 1.1 Full snapshot with `include`; schema update (verified by AC-1)
- [x] 1.2 Round-trip utility and test over all fixtures (verified by AC-2)
- [x] 1.3 Lifecycle tools and `dryRun`, SDK tests on both transports (verified by AC-3, AC-4 and AC-5)
- [ ] 1.4 `initialize` instructions (verified by AC-6)
- [ ] 1.5 README tool reference

## 2. Tests

- [ ] 2.1 Every scenario AC-1 to AC-6 has a test whose title carries `[lw-chg-013-mcp-lifecycle-and-full-snapshot/AC-n]`; UI scenarios are Playwright e2e

## 3. Close out

- [ ] 3.1 Pull request description lists every scenario with steps, expected result and test title
- [ ] 3.2 Mark the change done and regenerate `docs/plan/NEXT.md` after merge
- [ ] 3.3 Update the coverage rows of the requirements in mess-systems/requirements
