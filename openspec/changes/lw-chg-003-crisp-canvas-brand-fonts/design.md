# Design

## Context

The editor draws on one raw Canvas 2D element (`#canvas`) and a second one for the minimap. Both set `width` and `height` from the CSS size, so one canvas pixel covers one CSS pixel at any device pixel ratio. All sizes are multiplied by `viewport.scale` without rounding, the zoom factor is multiplied by 0.9, 1.1 or 1.2 per step, and the font is pinned to DejaVu Sans Mono so that headless PNG goldens are stable. The HTML interface already uses the brand fonts, but only the Latin Plex files and a single Noto Sans SC file are shipped.

A diagnosis run on 2026-12-05 confirmed the causes in a browser at device pixel ratio 1 and 2. Fixing the ratio alone raised the sharpness metric about 15 times on a 2x display (20.5 to 306 at zoom 1, 25.7 to 201 at zoom 1.37) and changed nothing at ratio 1 (368).

## Goals / Non-Goals

**Goals:**

- Canvas and minimap are sharp at ratio 1, 1.25, 1.5, 2 and 3, at any zoom, and stay sharp when the window moves between displays or the browser zoom changes.
- Canvas text uses the brand fonts with Latin, Cyrillic and Chinese coverage, loaded without a flash of fallback text that stays.
- Image baselines do not depend on fonts installed on the machine.
- A node title never overlaps the lines below it.

**Non-Goals:**

- DOM or SVG rendering of nodes or text, a hybrid renderer, a different canvas library.
- Text selection, search, accessibility tree or in-place text editing on the canvas.
- New model fields, new Figma frames, changes to export formats (PNG stays at scale 1, SVG stays vector).

## Decisions

### Resolution

- One helper sizes a canvas: `canvas.width = round(cssWidth * dpr)`, `canvas.height = round(cssHeight * dpr)`, then `ctx.setTransform(dpr, 0, 0, dpr, 0, 0)`. Where the browser reports `devicePixelContentBoxSize` through `ResizeObserver`, its value is used so that fractional ratios do not round differently from the compositor. The main canvas and the minimap both use the helper.
- All drawing, hit testing, fit-to-view and pointer mapping work in CSS pixels. The renderer receives the CSS size. Code that culls with `ctx.canvas.width` takes the CSS size as an argument instead.
- The ratio is watched with a `matchMedia('(resolution: Ndppx)')` query that is re-armed after each change, plus a `ResizeObserver` on the canvas itself (today only the toolbar is observed).

### Pixel alignment and zoom

- Coordinates and sizes of strokes and shape edges are rounded to `1 / dpr` CSS pixels by one helper. Border width is `max(1, round(width * scale * dpr)) / dpr`; odd device-pixel widths are offset by half a device pixel. Text baselines are rounded the same way.
- Wheel and button zoom move between discrete steps (0.5, 0.75, 1, 1.25, 1.5, 2) and snap to 100 percent. The allowed range stays 0.2 to 3; any extra steps at the ends stay discrete (for example 0.25, 2.5, 3). Fit-to-view can still produce any scale, which is why geometry is rounded and not only the zoom. A sharpness check at a fit-to-view scale of 137 percent covers that case (137 percent is not a wheel or button step).
- The constant `MIN_LABEL_PX` is 8 CSS pixels. Any canvas text whose computed font size is below that value is not drawn.

### Node text layout

- The title gets its own area, the subtitle gets what is left, and the property line gets a reserved strip at the bottom that the title and subtitle both respect. A title or subtitle that does not fit is cut with an ellipsis inside its area. Today `propsReserve` is applied to the subtitle only.

### Fonts

- Roles follow the Figma frames, which use IBM Plex Sans (Regular, Medium, SemiBold) and IBM Plex Mono (Regular, Medium): node titles Plex Sans 600, subtitles and descriptions Plex Sans 400, meta lines such as `props: N` Plex Mono 400 (500 for emphasis). The role mapping is confirmed against the Figma file, read only, before implementation (task 4.1).
- Font stacks come from the brand tokens (`--font-sans`, `--font-mono`, `--font-zh` in `mess-systems/brand`), exposed from one module in `arch-render` instead of the fixed `DEFAULT_FONT`.
- Files, all woff2 under OFL: IBM Plex Sans Cyrillic 400, 500, 600 (about 45 KB together) and IBM Plex Mono Cyrillic 400, 500 (about 17 KB), next to the existing Latin files (about 109 KB). Noto Sans SC 400 and 700 are shipped as the `unicode-range` slices from the `@fontsource/noto-sans-sc` package (about 190 files: 97 slices per weight, 25 to 40 KB each, about 2.4 MB per weight on disk), not as one file per weight. A page without Chinese text requests none and a page with Chinese text requests only the slices it needs. Net repository growth is about 2.5 MB. Licence files for IBM Plex and Noto Sans SC are copied next to the fonts and listed in `NOTICE`. `scripts/sync-brand-fonts.ts` generates the files and `fonts.css`.
- Before drawing, the client scans the text of the active view for Cyrillic and CJK characters, calls `document.fonts.load()` for the faces it needs with a sample of that text, and sets the redraw flag when the promises settle. A `loadingdone` listener covers faces that load later, for example after a label is edited to contain Chinese text.
- The Chinese face is listed after the Latin face in the stack, so Latin and Cyrillic glyphs never come from Noto.

### Headless renderer and image baselines

- The headless renderer registers the repository fonts explicitly (`GlobalFonts.registerFromPath` in `@napi-rs/canvas`, woff2 is accepted) and does not depend on system fonts. The font directory is passed in by the caller, so `check:boundaries` stays green.
- Repository fonts are always registered and referenced under private font-family aliases, not the public names IBM Plex Sans, IBM Plex Mono or Noto Sans SC, so a system-installed copy cannot shadow them on the canvas or in the headless renderer. The canvas font stack and the headless stack are built from those aliases. LW-NFR-TST-006 is checked by rendering with and without the system font directory visible.
- PNG goldens are re-shot once with the repository fonts in the same pull request. The CI step that installs `fonts-dejavu-core` is removed, and `docs/TOOLCHAIN.md` and the golden test comment are updated.

### Verification

- Sharpness metric: variance of the Laplacian of an element screenshot of the canvas, computed in a test helper. The starting rule is that the metric at device pixel ratio 2 is at least 50 percent of its value at ratio 1 on the same fixture and zoom. The numeric threshold is calibrated on the first green run and then frozen in the test.
- End-to-end checks run at device pixel ratios 1, 2 and 1.5. A change of the ratio at runtime is emulated through the browser protocol device metrics override. Helpers that treat `canvas.width` as CSS pixels (for example `nodeCenter`) switch to the CSS size.
- Not verified by the diagnosis and part of the acceptance run (task 5.2): a real 2x laptop display, Windows at 125 and 150 percent scaling, Safari and Firefox.

## Risks / Trade-offs

- Fractional ratios (1.25, 1.5) round the backing size; rounding the CSS size and the physical size separately can leave a blurred last row. The `devicePixelContentBoxSize` path and the 1.5 e2e case exist to catch this.
- About 190 Noto slice files in the repository is noisy. They are generated and listed in one folder; the alternative of a single 1.1 MB file per weight is rejected because it is downloaded in full as soon as any Chinese character is shown.
- Plex Sans 600 for titles replaces `bold` (700), which has no Plex Sans file in the project. Chinese titles fall back to Noto Sans SC 700, so weight differs slightly between scripts.
- The sharpness metric depends on the content of the fixture. It guards against regressions and does not prove absolute quality, which the acceptance run on real displays covers.

The maintainer settled the former open questions on 2026-12-05: discrete zoom steps that snap to 100 percent, `MIN_LABEL_PX` of 8 CSS pixels with all smaller text hidden, Noto Sans SC as `unicode-range` slices (about 190 files), the starting sharpness rule above, and private font-family aliases so system fonts cannot shadow the repository files.

## Figma

No new frame. Existing frames that show the canvas and its text are the visual reference; their status stays as in `docs/design/index.yaml`:

- LW-UI-019 Cloud template: nested containers: https://www.figma.com/design/OEoN3K4GnszuNu7rSHqQ6N/linked-workspace-editor-UI?node-id=42-138 (status: implemented)
- LW-UI-001 Node edit popover: https://www.figma.com/design/OEoN3K4GnszuNu7rSHqQ6N/linked-workspace-editor-UI?node-id=37-145 (status: implemented)

## Requirements

- LW-FR-RND-008 (Must, v0.2): canvas and minimap resolution follows the display
- LW-FR-RND-009 (Should, v0.2): device pixel alignment, round zoom steps, minimum label size
- LW-FR-RND-010 (Should, v0.2): node title does not overlap the lines below it
- LW-FR-I18N-004 (Must, v0.2): brand fonts on the canvas with Russian and Chinese coverage
- LW-NFR-TST-006 (Should, v0.2): image baselines use repository fonts only

The requirement rows are in the open pull request mess-systems/requirements#6 and appear on main when it is merged.
