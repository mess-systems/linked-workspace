<!--
This text is the review and acceptance record. Fill every section; write "none" where nothing applies.
English only. No secrets, hostnames, addresses or personal data. Delete these comments before you submit.
Leave the scenario checkboxes unticked: they are for the reviewer. Merging this pull request is the acceptance.
-->

## Change

- Issue: Closes #
- OpenSpec change: `lw-chg-...`
- Requirements: LW-FR-... <!-- comma separated ids; release notes group pull requests by these -->
- Design frames: LW-UI-... <!-- ids from docs/design/index.yaml, or "none" -->
- Milestone: v0.x.0
- Label: <!-- exactly one of feature, fix, docs, ci, chore; add breaking if it breaks users -->

## How to verify

Start the review stand. It builds the app, uses a throwaway copy of the fixture data, needs no secrets, and stops with Ctrl+C:

```bash
git fetch origin && git switch <branch>
bun install --frozen-lockfile
bun run preview            # prints http://127.0.0.1:8180/ ; add -- --mock-agent for the agent dock
```

Extra setup for this change, if any: <!-- for example "open the Settings dialog first"; otherwise "none" -->

### Acceptance scenarios

One entry per `AC-n` of the change, in the order of the spec (`openspec/changes/<name>/specs/*/spec.md`).

- [ ] **<change-name>/AC-1** <title of the scenario>
  - Steps: <what to click or type, in user terms>
  - Expected: <what the reviewer sees>
  - Automated: <test file and the test title that carries `[<change-name>/AC-1]`, or "manual only">
- [ ] **<change-name>/AC-2** ...

## Screens

Screenshots from e2e (`apps/workspace/tests/e2e/artifacts/`), one per viewport, next to the Figma frame. Attach the images, or list the file names when you cannot upload.

| Viewport | Screenshot | Figma frame |
|---|---|---|
| 1280x720 | | LW-UI-NNN <figma url from docs/design/index.yaml> |
| 1024x640 | | |
| 1280x557 | | |

Themes and languages checked: <light / dark; en / ru / zh-CN>

Tick only commands you ran and that were green. Record the exit code of `check:all`; a subset of checks claimed green is not acceptance.

- [ ] `bun run verify`
- [ ] `bun run check:all` exit 0 (forbidden, lockfile, acceptance, archive, plan, skills, decisions, thresholds)
- [ ] end-to-end tests, when the project has them

### Live smoke (UI, MCP or agent changes)

- [ ] Open a model with two or more views in the browser and switch to a non-default view.
- [ ] Make an unsaved edit, then call MCP `get_model` / `canvas_act`: no false `stale`, no false `REMOVED`.
- [ ] Ask the built-in agent to add elements and relations: they appear on the active view with arrows.
- [ ] Select a pending proposal: the canvas switches to the preview and fits; deselect restores the live canvas.
- [ ] The proposal operations list shows localized labels (no raw keys) in `en`, `ru` and `zh-CN`.
- [ ] `render_png` of a view with a container renders edges inside the container visibly.
- [ ] If the PR touches client UI, run e2e tests even when the PR text says "no UI changes".

## Deviations from the spec

<!-- What differs from the OpenSpec change, the requirement or the Figma frame, and why. "None" if nothing. -->

## Known limitations and follow-ups

<!-- What is not done or not verified, open questions from design.md that are still open, issues to file. -->

## Calibrated thresholds

<!-- "none", or each changed threshold with its Threshold-Evidence commit. A threshold change is its own commit. -->

## Friction log

<!-- Every detour of the run: what broke, time lost, cause, and the guardrail that would have prevented it. "none" if the run had no detours. Describe, do not paste: raw agent logs are not stored or published. -->

| Detour (what broke) | Time lost | Cause | Guardrail that would prevent it |
|---|---|---|---|

## Implementation items

<!-- For runs with several commits. done = acceptance met and verify plus e2e green; otherwise partial or blocked, with the reason. -->

| Item | Commit | Tests (unit / e2e) | Status | Notes |
|---|---|---|---|---|
