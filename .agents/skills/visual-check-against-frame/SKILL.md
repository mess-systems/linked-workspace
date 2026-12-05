---
name: visual-check-against-frame
description: Checks a linked-workspace UI change against its Figma frame (LW-UI-NNN) and records the result. Use when a task implements or polishes a screen, popup, dock, dialog or theme, when a frame id or LW-UI number is mentioned, or before marking a design as implemented in docs/design/index.yaml. Read-only on Figma. Covers finding the frame, taking measurements, viewports, themes, languages, e2e screenshots and the pull request evidence.
license: AGPL-3.0-only
---

# Check a UI change against its Figma frame

## 1. Find the frame

1. `docs/design/index.yaml`: find the `LW-UI-NNN` item. It gives the Figma file URL, the node id, the status and the notes.
2. Figma is **read-only** for you. Do not write, rename, duplicate the file, add comments or Dev resources, or set Dev Mode status. Open only the file named in the index. Writes of any kind need the maintainer's explicit approval for that exact frame.
3. If you cannot read Figma (no access, no tool), say so and mark the item `blocked`. Do not draw the layout from memory or by eye.

## 2. Take values from the frame

Read, do not estimate: sizes, spacing, radii, typography, token names (colour variables), icon names and states (default, hover, focus, disabled).

- Colours come from tokens only (the `no-hardcoded-colors` test enforces it). Map each frame colour to its token.
- Do not invent product commands or screens. If the frame lacks something the code needs, list it in the report.
- Decisions already accepted (sizes, shortcuts, naming) live in `DECISIONS-NIGHT.md`, `docs/adr/` and the `note` of the index item. Read them first and do not reopen them.

## 3. Implement, then measure

Prefer assertions on measurable values over screenshots: bounding box width of a dock, computed CSS custom properties, focus order, visible text per locale.

## 4. Run it at the standard sizes

Use `forEachViewport` from `apps/workspace/tests/e2e/viewports.ts`: 1280x720, 1024x640, 1280x557. Also check:

- light and dark theme (`data-theme` on the root);
- the three languages en, ru, zh-CN (Russian strings are longer; nothing may overflow or be clipped);
- keyboard use: Tab order, Esc, Enter.

## 5. Take screenshots for comparison

In a Playwright scenario: `await page.screenshot({ path: 'apps/workspace/tests/e2e/artifacts/<LW-UI-NNN>-<viewport>-<theme>.png' })`. The `artifacts/` directory is gitignored. Export the same frame from Figma at 1x and compare side by side. Do not commit screenshots unless the task names `docs/screenshots/`. Do not add pixel-golden UI tests unless the task asks; golden PNGs in this repository are for headless renders only.

## 6. Record the result

- Pull request description: one row per frame with what was taken from which node, what still differs, and the viewports, themes and languages you ran.
- If the frame is fully implemented: set `status: implemented` for it in `docs/design/index.yaml` with evidence paths, run `bun run plan:next`, and commit `docs/plan/NEXT.md`. If differences remain, keep the current status and list them. Do not claim `implemented` with known drift.
- Never set `figma_dev_status` or `ready-for-dev` yourself. The maintainer's yes in chat comes first.
