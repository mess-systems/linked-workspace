# Branding and themes

linked-workspace uses the visual language of **mess.systems**. Tokens, logo rules and type come from [`mess-systems/brand`](https://github.com/mess-systems/brand). Do not invent “similar” hex values.

## Tokens

| File | Role |
|---|---|
| [`apps/workspace/public/styles/brand-tokens.css`](../apps/workspace/public/styles/brand-tokens.css) | Exact copy of brand `tokens/tokens.css` (single source; served by the app) |
| [`apps/workspace/public/styles/brand-layers.css`](../apps/workspace/public/styles/brand-layers.css) | Layer / flow / canvas semantic tokens built only from `--ms-*` / `--bg-*` / `--text-*` |
| [`apps/workspace/public/styles/app.css`](../apps/workspace/public/styles/app.css) | UI chrome — semantic tokens only (`--bg-*`, `--text-*`, `--border-*`, …) |

Sync from a local brand checkout:

```sh
# default BRAND_DIR=../brand
bun scripts/sync-brand-tokens.ts
bun scripts/sync-brand-tokens.ts --check   # CI: fail if the copy drifted
bun scripts/sync-brand-fonts.ts            # refresh self-hosted woff2 under public/fonts
```

Attribution for the tokens: **mess.systems, Pavel Evdokimov** (CC BY 4.0). The mark, wordmark and name “mess.systems” are **not** under CC BY — see brand [`TRADEMARK.md`](https://github.com/mess-systems/brand/blob/main/TRADEMARK.md) and this repository’s [`NOTICE`](../NOTICE).

## Themes

- Default: follow `prefers-color-scheme` (no `data-theme` on `<html>`).
- Header switcher: System / Light / Dark.
- Light and dark pin `data-theme="light|dark"`; System removes the attribute.
- Preference key: `linked-workspace.theme` in `localStorage`.
- An inline script in `index.html` applies the choice before first paint.
- The live canvas reads CSS variables via `getComputedStyle` (`syncCanvasThemeFromDocument`) and redraws on `linked-workspace:theme-changed`.
- PNG/SVG export uses the **light** brand palette by default (`useLightCanvasTheme` in the export path). `.archjson` is unchanged.

## ArchiMate-style layers

Layer strokes/fills are semantic tokens in `brand-layers.css`, derived from the brand palette only:

| Layer | Light stroke | Dark stroke | Fill |
|---|---|---|---|
| business | `--ms-amber-700` | `--ms-amber-300` | `--bg-surface` |
| application | `--ms-link-600` | `--ms-link-300` | `--bg-surface` |
| technology | `--ms-green-600` | `--ms-green-300` | `--bg-surface` |
| motivation | `--ms-ink-600` | `--ms-ink-300` | `--bg-surface` |

Node titles use `--canvas-label-on-node` (`--text-primary`) and descriptions use `--canvas-label-muted` (`--text-secondary`) so contrast stays at WCAG 2.2 AA on the layer fill. Long descriptions wrap inside the node and ellipsize by height; full text is available as a canvas tooltip on hover. Flow colours use ink / link / green / amber / signal (`--text-accent` / `--ms-signal-700` on light for small text — not `signal/500`, which is 3.8:1).

## Signal

Red (`--brand-signal` / `--text-accent`) is only for attention: validation errors, unsaved changes, collaboration conflicts. At most one signal element per screen. Links use `--text-link`; success / warning use green / amber status tokens.

## Adding a colour

1. If the brand repo gains a new primitive or semantic token, sync `brand-tokens.css`.
2. Map UI needs to an existing semantic token, or add a product semantic in `brand-layers.css` / `app.css` that references `--ms-*` only.
3. Never hardcode a new hex in components. Canvas code reads `getCanvasTheme()`.

## Contrast (key pairs)

Measured against brand documented ratios on `--bg-canvas` (WCAG 2.2):

| Pair | Light | Dark |
|---|---|---|
| `--text-primary` on `--bg-canvas` | 15.0 : 1 | 15.7 : 1 |
| `--text-secondary` on `--bg-canvas` | 5.8 : 1 | 7.3 : 1 |
| `--text-accent` on `--bg-canvas` | 5.8 : 1 | 7.2 : 1 |
| `--text-link` on `--bg-canvas` | 6.3 : 1 | 8.6 : 1 |
| Layer label (`--canvas-label-on-node` / muted) on `--bg-surface` | ≥ AA | ≥ AA |

`signal/500` on light backgrounds is 3.8 : 1 — graphics and large text only; small UI text uses `--text-accent`.
