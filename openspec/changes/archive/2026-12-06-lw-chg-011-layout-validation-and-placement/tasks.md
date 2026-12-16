# Tasks

Depends on: none. Start only when these are on `origin/main`.

## 1. Implementation

- [ ] 1.1 Title-first rule in the canvas and headless renderers; regression test with a pixel or text-layer assertion (verified by AC-1)
- [ ] 1.2 `validateLayout` and its use in `canvas_act`; schema update (verified by AC-2 and AC-3)
- [ ] 1.3 `place` strategies (verified by AC-4 and AC-5)
- [ ] 1.4 `auto_layout` operation (verified by AC-6)

## 2. Tests

- [ ] 2.1 Every scenario AC-1 to AC-6 has a test whose title carries `[lw-chg-011-layout-validation-and-placement/AC-n]`; AC-1 is covered by unit tests of the shared renderer (`packages/arch-render/src/editor/lw-chg-011.test.ts`), AC-2 to AC-6 by `canvas_act` tests (`apps/workspace/src/workspace/lw-chg-011-mcp.test.ts`, `lw-chg-011-layout-validation-and-placement.test.ts`)

## 3. Close out

- [ ] 3.1 Pull request description lists every scenario with steps, expected result and test title
- [ ] 3.2 Mark the change done and regenerate `docs/plan/NEXT.md` after merge
- [ ] 3.3 Update the coverage rows of the requirements in mess-systems/requirements
