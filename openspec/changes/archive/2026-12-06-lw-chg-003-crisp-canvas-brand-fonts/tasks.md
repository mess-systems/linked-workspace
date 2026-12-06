# Tasks

## 1. Canvas resolution (#12)

- [x] 1.1 Helper that sizes a canvas from CSS size and device pixel ratio (with `devicePixelContentBoxSize` where available) and sets the transform
- [x] 1.2 Main canvas: replace the 26 or so uses of `canvas.width` and `canvas.height` as CSS pixels (`collab-app.ts`, `library.ts`), pointer mapping, fit-to-view, wheel zoom, selection toolbar placement
- [x] 1.3 Renderer: pass the CSS size into `renderDiagram`, `nodes.ts` and `edges.ts` culling instead of reading `ctx.canvas.width`
- [x] 1.4 Minimap uses the same helper; viewport rectangle and click-to-pan use CSS pixels
- [x] 1.5 Watch the ratio (`matchMedia` re-armed) and the canvas size (`ResizeObserver` on the canvas)

## 2. Pixel alignment and node layout (#12)

- [x] 2.1 Rounding helper to `1 / dpr` for coordinates, border widths and text baselines; apply to nodes, edges, shapes, grid, selection chrome
- [x] 2.2 Discrete zoom steps for wheel and buttons (0.5, 0.75, 1, 1.25, 1.5, 2) that snap to 100 percent
- [x] 2.3 `MIN_LABEL_PX` constant equal to 8 CSS pixels; any canvas text below that size is not drawn
- [x] 2.4 Node text areas: title, subtitle and property line reserve; ellipsis inside the area (the `props: N` overlap)

## 3. Fonts (#12)

- [x] 3.1 Extend `scripts/sync-brand-fonts.ts`: Cyrillic woff2 for Plex Sans 400, 500, 600 and Plex Mono 400, 500; Noto Sans SC 400 and 700 as `unicode-range` slices; generate `public/styles/fonts.css`
- [x] 3.2 Licence files for IBM Plex and Noto Sans SC next to the fonts; update `NOTICE`
- [x] 3.3 Font stacks from the brand tokens in one module in `arch-render`; remove `DEFAULT_FONT`
- [x] 3.4 Client: detect Cyrillic and CJK in the active view, `document.fonts.load()` for those faces, redraw on completion and on `loadingdone`

## 4. Baselines and tests (#12)

- [x] 4.1 Confirm the font roles against the Figma file (read only) and note any difference in design.md
- [x] 4.2 Headless renderer and the canvas register repository fonts under private family aliases so system fonts cannot shadow them; font directory passed by the caller
- [x] 4.3 Re-shoot PNG goldens; remove the `fonts-dejavu-core` step from `.github/workflows/ci.yml`; update `docs/TOOLCHAIN.md` and the golden test comment
- [x] 4.4 Sharpness helper (variance of the Laplacian) and its calibrated thresholds
- [x] 4.5 Unit tests: pixel alignment at ratios 1, 1.5, 2; node text areas do not intersect at zoom 0.5, 1, 2; minimum label size
- [x] 4.6 E2E at device pixel ratios 1, 2 and 1.5: backing size of canvas and minimap, window resize, runtime ratio change, sharpness at zoom 100 percent and at a fit-to-view scale of 137 percent, discrete zoom steps and snap to 100 percent, Russian and Chinese fixture with font checks, no Chinese file request without Chinese text, pointer and drag at every ratio
- [x] 4.7 Update e2e helpers that treat `canvas.width` as CSS pixels
- [ ] 4.8 Tag implementations with OpenFastTrace markers (`[impl->req~LW-FR-RND-008~1]` and so on) once the requirement files exist

## 5. Acceptance run (#12)

- [ ] 5.1 Pull request description lists AC-1 to AC-14 with a pass mark and a screenshot at ratio 1 and 2 for each visual scenario
- [ ] 5.2 Manual run by the maintainer on a real 2x display, Windows at 125 and 150 percent, Safari and Firefox; record findings in the pull request

## 6. Close out

- [x] 6.1 Mark the change done and regenerate `docs/plan/NEXT.md`
- [ ] 6.2 Update the coverage rows of the five requirements in mess-systems/requirements
