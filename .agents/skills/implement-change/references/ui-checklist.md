# UI checklist for user-visible changes

Apply to every item that adds or changes visible UI.

1. Words: show people plain language. Internal terms (`viewNode`, `viewEdge`, archjson, `LW-FR-...`) never appear in interface text.
2. Strings: every visible string goes through the catalogs `apps/workspace/public/i18n/{en,ru,zh-CN}/strings.json` with `t()` from `src/client/i18n.ts`, or the `data-i18n`, `data-i18n-placeholder`, `data-i18n-title`, `data-i18n-aria` attributes. Add a new key to all three locales in the same commit. Keep the parity and coverage tests green.
3. Dashes: no em dash or en dash in any locale or in documentation. Russian text avoids "not X, but Y" constructions.
4. Colours: only design tokens (the `no-hardcoded-colors` test enforces it). Check light and dark themes.
5. Dialogs and messages: only `toast`, `confirmDialog`, `promptDialog`. Native `alert`, `confirm`, `prompt` are not allowed (the e2e helpers fail the test on one).
6. Accessibility: new interactive elements work with the keyboard (focus, Esc, Enter), have an `aria-label` or a visible label, and a stable `data-testid`.
7. Tests: a unit test where the logic is pure, an e2e test where there is UI. Run at least one UI scenario through `forEachViewport` from `apps/workspace/tests/e2e/viewports.ts` (1280x720, 1024x640, 1280x557). If that makes the item too long, run 1280x720 and 1280x557 and say so in the report.
8. e2e uses the mock LLM in `apps/workspace/tests/e2e/mock-llm.ts`. Ports come from `LW_E2E_PORT` (default 8196) and `LW_E2E_LLM_PORT` (default 8197); override them in `AGENTS.local.md` notes when a port is busy. Never use a real model key.
9. Test hooks: window hooks named `__lw*` exist only with `LW_TEST_HOOK=1`. The production bundle must contain none except `__lwCanvasSynced`.
10. Icons: use existing icons or small inline SVG unless the change adds an icon package (that is a dependency, see `add-dependency`).
