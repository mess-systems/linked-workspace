# Tasks

Depends on: `lw-chg-013-mcp-lifecycle-and-full-snapshot`, `lw-chg-014-new-model-and-import-proposals`. Start only when these are on `origin/main`.

## 1. Implementation

- [x] 1.1 `docs/agents.md` and docs test (verified by AC-1)
- [x] 1.2 README preview note (verified by AC-2)
- [x] 1.3 Agent button with `llm: off` (verified by AC-3)
- [x] 1.4 `render_png` tool (verified by AC-4)
- [x] 1.5 Conformance fixture and CI step (verified by AC-5)
- [x] 1.6 `--json` output (verified by AC-6)

## 2. Tests

- [x] 2.1 Every scenario AC-1 to AC-6 has a test whose title carries `[lw-chg-017-agent-docs-and-conformance/AC-n]`; UI scenarios are Playwright e2e

## 3. Close out

- [ ] 3.1 Pull request description lists every scenario with steps, expected result and test title
- [ ] 3.2 Mark the change done and regenerate `docs/plan/NEXT.md` after merge
- [ ] 3.3 Update the coverage rows of the requirements in mess-systems/requirements
