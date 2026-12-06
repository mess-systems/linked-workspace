# Tasks

Depends on: `lw-chg-010-stable-ids-structured-errors`. Start only when these are on `origin/main`.

## 1. Implementation

- [x] 1.1 One write path module used by `PUT`, `save`, import, template instantiate and accept (verified by AC-1, AC-3 and AC-4)
- [x] 1.2 `If-Match`, `applied` and `revision` in responses (verified by AC-2)
- [x] 1.3 Import and export endpoints (verified by AC-1 and AC-5)
- [x] 1.4 UI session cookie, agent principal for REST without it, denials and audit (verified by AC-6, AC-7 and AC-8)
- [x] 1.5 Move first-party REST callers; README section on the write path and on what the UI session is and is not

## 2. Tests

- [x] 2.1 Every scenario AC-1 to AC-8 has a test whose title carries `[lw-chg-012-one-write-path/AC-n]`; UI scenarios are Playwright e2e

## 3. Close out

- [ ] 3.1 Pull request description lists every scenario with steps, expected result and test title
- [ ] 3.2 Mark the change done and regenerate `docs/plan/NEXT.md` after merge
- [ ] 3.3 Update the coverage rows of the requirements in mess-systems/requirements
