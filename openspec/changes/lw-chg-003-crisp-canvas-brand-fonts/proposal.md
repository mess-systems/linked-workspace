# Proposal

## Why

On a display with a device pixel ratio above 1 the canvas is drawn at CSS resolution and stretched by the browser, so text and borders look soft next to the HTML panels. The canvas also draws with a system monospace font instead of the mess.systems brand fonts, and the project ships IBM Plex Mono without Cyrillic, so Russian labels fall back to another face. LW-FR-RND-008 and LW-FR-I18N-004 (both Must, v0.2) require a sharp canvas and brand fonts with Russian and Chinese coverage. This is also the first change that carries acceptance scenarios with stable ids (AC-1 and up), written before implementation.

## What Changes

- Canvas and minimap backing stores follow the device pixel ratio. Drawing is redone when the ratio or the size changes, with no reload.
- Zoom moves in discrete steps (0.5, 0.75, 1, 1.25, 1.5, 2) and snaps to 100 percent; borders, coordinates and text baselines are aligned to whole device pixels; any text below 8 CSS pixels is not drawn.
- A node title no longer overlaps the property line or the subtitle.
- The canvas uses the brand fonts: IBM Plex Sans (titles, descriptions), IBM Plex Mono (meta lines), Noto Sans SC (Chinese, loaded on demand as about 190 `unicode-range` slices). Fonts are self-hosted with Cyrillic and with licence files, and are referenced under private font-family aliases so system fonts cannot shadow them. The canvas waits for font loading and redraws.
- The DejaVu Sans Mono dependency is removed. PNG goldens and browser baselines use only fonts from the repository and are re-shot. CI no longer installs system fonts.
- End-to-end checks at device pixel ratios 1, 2 and 1.5 and a sharpness metric (variance of the Laplacian).

Out of scope: moving nodes or text to DOM or SVG, a hybrid renderer, text selection or accessibility tree on the canvas, data model changes, new Figma frames.

Estimate: about 2 days for one developer, plus up to half a day for headless font registration and re-shooting baselines.

## Capabilities

### New Capabilities

- `canvas-rendering`: how the editor canvas and the minimap are drawn: resolution, pixel alignment, node text layout, fonts and image baselines.

### Modified Capabilities

## Impact

- Client: `apps/workspace/src/client/collab-app.ts` (canvas size, pointer mapping, fit and zoom, minimap), `library.ts`.
- Renderer: `packages/arch-render/src/editor/*` (viewport, nodes, edges, constants, headless render).
- Fonts and styles: `apps/workspace/public/fonts`, `public/styles/fonts.css`, `scripts/sync-brand-fonts.ts`, `NOTICE`.
- Tests and CI: unit tests, e2e tests and helpers that treat `canvas.width` as CSS pixels, PNG goldens, `.github/workflows/ci.yml`.

## Traceability

- Status: done
- Requirements: LW-FR-RND-008, LW-FR-RND-009, LW-FR-RND-010, LW-FR-I18N-004, LW-NFR-TST-006
- Design: none (no new frame; reference frames are listed in design.md)
- Milestone: v0.2.0
- Issues: #12
- Done: implemented in PR #22 (merged).
