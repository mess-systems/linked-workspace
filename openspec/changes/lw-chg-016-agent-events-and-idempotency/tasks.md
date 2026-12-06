# Tasks

Depends on: `lw-chg-012-one-write-path`, `lw-chg-013-mcp-lifecycle-and-full-snapshot`. Start only when these are on `origin/main`.

## 1. Implementation

- [ ] 1.1 Event channel and event types, replay (verified by AC-3, AC-4 and AC-5)
- [ ] 1.2 Idempotency keys stored with proposals (verified by AC-1 and AC-2)
- [ ] 1.3 README and `docs/agents.md` (if present) event section

## 2. Tests

- [ ] 2.1 Every scenario AC-1 to AC-5 has a test whose title carries `[lw-chg-016-agent-events-and-idempotency/AC-n]`; UI scenarios are Playwright e2e

## 3. Close out

- [ ] 3.1 Pull request description lists every scenario with steps, expected result and test title
- [ ] 3.2 Mark the change done and regenerate `docs/plan/NEXT.md` after merge
- [ ] 3.3 Update the coverage rows of the requirements in mess-systems/requirements
