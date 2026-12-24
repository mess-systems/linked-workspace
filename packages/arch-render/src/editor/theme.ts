// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Canvas / diagram colours (lw-chg-032 P7.4, ADR-022 step 4).
 *
 * The theme tokens live in the presentation profile (arch-core L2); this
 * module keeps only stateless helpers. There is NO module-level mutable
 * theme singleton anymore: the renderer receives the resolved presentation
 * ({@link ResolvedPresentation}) by argument, and the live UI resolves its
 * theme from the document CSS tokens at render time.
 *
 * Live UI resolves CSS semantic tokens via getComputedStyle.
 * Headless PNG/SVG export defaults to the light brand palette (mess.systems tokens).
 */
import {
  LIGHT_CANVAS_THEME,
  cloneCanvasTheme,
  resolveCanvasTheme,
  resolveProfile,
  type CanvasTheme,
  type PresentationProfile,
} from '@linked-workspace/arch-core';

export {
  DARK_CANVAS_THEME,
  LIGHT_CANVAS_THEME,
  cloneCanvasTheme,
  resolveCanvasTheme,
  type CanvasTheme,
} from '@linked-workspace/arch-core';

/**
 * Resolved presentation handed to every draw function (ADR-022 L3 input,
 * lw-chg-032 P7.4): the effective theme tokens plus the presentation profile
 * the view selected (edge flow styles resolve through it, P7.5).
 */
export type ResolvedPresentation = {
  theme: CanvasTheme;
  profile: PresentationProfile;
};

/**
 * Resolve the presentation for one render pass. Precedence per theme token:
 * built-in light defaults <- profile `theme` tokens <- `options.theme`
 * (a full token set, e.g. resolved from the live document CSS). Without a
 * profile the built-in default profile applies.
 */
export function resolvePresentation(options?: {
  theme?: CanvasTheme;
  profile?: PresentationProfile;
}): ResolvedPresentation {
  const profile = options?.profile ?? resolveProfile(undefined, undefined);
  const theme = resolveCanvasTheme(profile, options?.theme);
  return { theme, profile };
}

/** Relative luminance (sRGB), WCAG 2. */
export function relativeLuminance(hex: string): number {
  const h = hex.replace('#', '').trim();
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** Contrast ratio of two hex colours (WCAG 2). */
export function contrastRatio(fg: string, bg: string): number {
  const L1 = relativeLuminance(fg);
  const L2 = relativeLuminance(bg);
  const lighter = Math.max(L1, L2);
  const darker = Math.min(L1, L2);
  return (lighter + 0.05) / (darker + 0.05);
}

function cssVar(style: CSSStyleDeclaration, name: string, fallback: string): string {
  const v = style.getPropertyValue(name).trim();
  return v || fallback;
}

/** Resolve theme from CSS custom properties on `el` (usually document.documentElement). */
export function resolveCanvasThemeFromCss(el: Element | null | undefined): CanvasTheme {
  if (!el || typeof getComputedStyle !== 'function') {
    return cloneCanvasTheme(LIGHT_CANVAS_THEME);
  }
  const s = getComputedStyle(el);
  const L = LIGHT_CANVAS_THEME;
  return {
    bgCanvas: cssVar(s, '--bg-canvas', L.bgCanvas),
    bgSurface: cssVar(s, '--bg-surface', L.bgSurface),
    bgSubtle: cssVar(s, '--bg-subtle', L.bgSubtle),
    textPrimary: cssVar(s, '--text-primary', L.textPrimary),
    textSecondary: cssVar(s, '--text-secondary', L.textSecondary),
    textInverse: cssVar(s, '--text-inverse', L.textInverse),
    textAccent: cssVar(s, '--text-accent', L.textAccent),
    textLink: cssVar(s, '--text-link', L.textLink),
    borderDefault: cssVar(s, '--border-default', L.borderDefault),
    borderStrong: cssVar(s, '--border-strong', L.borderStrong),
    brandSignal: cssVar(s, '--brand-signal', L.brandSignal),
    grid: cssVar(s, '--canvas-grid', L.grid),
    selection: cssVar(s, '--canvas-selection', L.selection),
    labelOnNode: cssVar(s, '--canvas-label-on-node', L.labelOnNode),
    labelMuted: cssVar(s, '--canvas-label-muted', L.labelMuted),
    handle: cssVar(s, '--canvas-handle', L.handle),
    danger: cssVar(s, '--canvas-danger', L.danger),
    ok: cssVar(s, '--canvas-ok', L.ok),
    legendBg: cssVar(s, '--canvas-legend-bg', L.legendBg),
    legendBorder: cssVar(s, '--canvas-legend-border', L.legendBorder),
    layer: {
      business: {
        stroke: cssVar(s, '--layer-business-stroke', L.layer.business.stroke),
        fill: cssVar(s, '--layer-business-fill', L.layer.business.fill),
      },
      application: {
        stroke: cssVar(s, '--layer-application-stroke', L.layer.application.stroke),
        fill: cssVar(s, '--layer-application-fill', L.layer.application.fill),
      },
      technology: {
        stroke: cssVar(s, '--layer-technology-stroke', L.layer.technology.stroke),
        fill: cssVar(s, '--layer-technology-fill', L.layer.technology.fill),
      },
      common: {
        stroke: cssVar(s, '--layer-common-stroke', L.layer.common.stroke),
        fill: cssVar(s, '--layer-common-fill', L.layer.common.fill),
      },
      strategy: {
        stroke: cssVar(s, '--layer-strategy-stroke', L.layer.strategy.stroke),
        fill: cssVar(s, '--layer-strategy-fill', L.layer.strategy.fill),
      },
      implementation: {
        stroke: cssVar(s, '--layer-implementation-stroke', L.layer.implementation.stroke),
        fill: cssVar(s, '--layer-implementation-fill', L.layer.implementation.fill),
      },
      composite: {
        stroke: cssVar(s, '--layer-composite-stroke', L.layer.composite.stroke),
        fill: cssVar(s, '--layer-composite-fill', L.layer.composite.fill),
      },
      motivation: {
        stroke: cssVar(s, '--layer-motivation-stroke', L.layer.motivation.stroke),
        fill: cssVar(s, '--layer-motivation-fill', L.layer.motivation.fill),
      },
    },
    flow: {
      read: { color: cssVar(s, '--flow-read', L.flow.read.color), dash: [], width: 1.5 },
      write: { color: cssVar(s, '--flow-write', L.flow.write.color), dash: [], width: 1.6 },
      control: { color: cssVar(s, '--flow-control', L.flow.control.color), dash: [], width: 1.6 },
      data: { color: cssVar(s, '--flow-data', L.flow.data.color), dash: [], width: 1.6 },
      async: { color: cssVar(s, '--flow-async', L.flow.async.color), dash: [4, 4], width: 1.6 },
      feedback: { color: cssVar(s, '--flow-feedback', L.flow.feedback.color), dash: [2, 4], width: 1.4 },
    },
  };
}

/**
 * Theme of the live document, resolved from its CSS custom properties.
 * Pure: reads the DOM, writes no global state (lw-chg-032 P7.4). Callers pass
 * the result through the render call chain (render options / draw arguments).
 */
export function resolveLiveCanvasTheme(): CanvasTheme {
  const root = typeof document !== 'undefined' ? document.documentElement : null;
  return resolveCanvasThemeFromCss(root);
}

/**
 * Kept only for callers outside the lw-chg-032 P7.4 file set
 * (apps/workspace/src/client/theme.ts); unlike the pre-P7.4 version it no
 * longer stores any global state. Use {@link resolveLiveCanvasTheme} and pass
 * the theme by argument through the render call chain.
 */
export function syncCanvasThemeFromDocument(): CanvasTheme {
  return resolveLiveCanvasTheme();
}
