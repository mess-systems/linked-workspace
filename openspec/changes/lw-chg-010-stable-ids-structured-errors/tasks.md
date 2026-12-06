# Tasks

Depends on: none. Start only when these are on `origin/main`.

## 1. Implementation

- [ ] 1.1 Find why the preview stand re-keys models and fix it (verified by AC-2)
- [ ] 1.2 Id rule and duplicate-name check on every create path: editor, HTTP, template instantiate (verified by AC-1 and AC-3)
- [ ] 1.3 `schemas/errors/error.json` and one helper for HTTP and MCP errors; move every existing error path (verified by AC-4 and AC-5)
- [ ] 1.4 Contract test that walks the known error paths and validates each body (verified by AC-5)
- [ ] 1.5 Handshake hint (verified by AC-6)
- [ ] 1.6 README: error format and id rule

## 2. Tests

- [ ] 2.1 Every scenario AC-1 to AC-6 has a test whose title carries `[lw-chg-010-stable-ids-structured-errors/AC-n]`; UI scenarios are Playwright e2e

## 3. Close out

- [ ] 3.1 Pull request description lists every scenario with steps, expected result and test title
- [ ] 3.2 Mark the change done and regenerate `docs/plan/NEXT.md` after merge
- [ ] 3.3 Update the coverage rows of the requirements in mess-systems/requirements
