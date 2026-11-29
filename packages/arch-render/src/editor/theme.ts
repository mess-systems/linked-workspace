// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Canvas / diagram colours. Live UI resolves CSS semantic tokens via getComputedStyle.
 * Headless PNG/SVG export defaults to the light brand palette (mess.systems tokens).
 */

/** Light-theme fallbacks — same hex as brand tokens/tokens.css primitives (no invented colours). */
export const LIGHT_CANVAS_THEME = {
  bgCanvas: '#FAF9F6',
  bgSurface: '#FFFFFF',
  bgSubtle: '#F1EEE6',
  textPrimary: '#1F2328',
  textSecondary: '#59636E',
  textInverse: '#FAF9F6',
  textAccent: '#B5341A',
  textLink: '#0B5CAD',
  borderDefault: '#D8DEE4',
  borderStrong: '#818B98',
  brandSignal: '#E5482D',
  grid: '#D8DEE4',
  selection: '#0B5CAD',
  labelOnNode: '#1F2328',
  labelMuted: '#59636E',
  handle: '#0B5CAD',
  danger: '#B5341A',
  ok: '#2E7D5B',
  legendBg: '#FFFFFF',
  legendBorder: '#D8DEE4',
  layer: {
    business: { stroke: '#8A5A12', fill: '#FFFFFF' },
    application: { stroke: '#0B5CAD', fill: '#FFFFFF' },
    technology: { stroke: '#2E7D5B', fill: '#FFFFFF' },
    motivation: { stroke: '#424A53', fill: '#FFFFFF' },
  },
  flow: {
    read: { color: '#59636E', dash: [] as number[], width: 1.5 },
    write: { color: '#B5341A', dash: [] as number[], width: 1.6 },
    control: { color: '#0B5CAD', dash: [] as number[], width: 1.6 },
    data: { color: '#2E7D5B', dash: [] as number[], width: 1.6 },
    async: { color: '#8A5A12', dash: [4, 4] as number[], width: 1.6 },
    feedback: { color: '#818B98', dash: [2, 4] as number[], width: 1.4 },
  },
} as const;

/** Dark-theme fallbacks — brand dark semantics (ink-850 surface, ink-100/300 text). */
export const DARK_CANVAS_THEME = {
  bgCanvas: '#111418',
  bgSurface: '#1A1E24',
  bgSubtle: '#1A1E24',
  textPrimary: '#EAEDF0',
  textSecondary: '#9AA4AF',
  textInverse: '#111418',
  textAccent: '#FF7A5C',
  textLink: '#6CB6FF',
  borderDefault: '#2D333B',
  borderStrong: '#818B98',
  brandSignal: '#FF7A5C',
  grid: '#2D333B',
  selection: '#6CB6FF',
  labelOnNode: '#EAEDF0',
  labelMuted: '#9AA4AF',
  handle: '#6CB6FF',
  danger: '#FF7A5C',
  ok: '#3FB27F',
  legendBg: '#1A1E24',
  legendBorder: '#2D333B',
  layer: {
    business: { stroke: '#E3A548', fill: '#1A1E24' },
    application: { stroke: '#6CB6FF', fill: '#1A1E24' },
    technology: { stroke: '#3FB27F', fill: '#1A1E24' },
    motivation: { stroke: '#9AA4AF', fill: '#1A1E24' },
  },
  flow: {
    read: { color: '#818B98', dash: [] as number[], width: 1.5 },
    write: { color: '#FF7A5C', dash: [] as number[], width: 1.6 },
    control: { color: '#6CB6FF', dash: [] as number[], width: 1.6 },
    data: { color: '#3FB27F', dash: [] as number[], width: 1.6 },
    async: { color: '#E3A548', dash: [4, 4] as number[], width: 1.6 },
    feedback: { color: '#818B98', dash: [2, 4] as number[], width: 1.4 },
  },
} as const;

export type CanvasTheme = {
  bgCanvas: string;
  bgSurface: string;
  bgSubtle: string;
  textPrimary: string;
  textSecondary: string;
  textInverse: string;
  textAccent: string;
  textLink: string;
  borderDefault: string;
  borderStrong: string;
  brandSignal: string;
  grid: string;
  selection: string;
  labelOnNode: string;
  labelMuted: string;
  handle: string;
  danger: string;
  ok: string;
  legendBg: string;
  legendBorder: string;
  layer: {
    business: { stroke: string; fill: string };
    application: { stroke: string; fill: string };
    technology: { stroke: string; fill: string };
    motivation: { stroke: string; fill: string };
  };
  flow: {
    read: { color: string; dash: number[]; width: number };
    write: { color: string; dash: number[]; width: number };
    control: { color: string; dash: number[]; width: number };
    data: { color: string; dash: number[]; width: number };
    async: { color: string; dash: number[]; width: number };
    feedback: { color: string; dash: number[]; width: number };
  };
};

let activeTheme: CanvasTheme = { ...LIGHT_CANVAS_THEME, layer: { ...LIGHT_CANVAS_THEME.layer }, flow: { ...LIGHT_CANVAS_THEME.flow } };

export function getCanvasTheme(): CanvasTheme {
  return activeTheme;
}

export function setCanvasTheme(theme: CanvasTheme): void {
  activeTheme = theme;
}

export function useLightCanvasTheme(): void {
  activeTheme = structuredClone(LIGHT_CANVAS_THEME) as CanvasTheme;
}

export function useDarkCanvasTheme(): void {
  activeTheme = structuredClone(DARK_CANVAS_THEME) as CanvasTheme;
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
    return structuredClone(LIGHT_CANVAS_THEME) as CanvasTheme;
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

/** Sync active theme from the live document (no-op in headless without CSS). */
export function syncCanvasThemeFromDocument(): CanvasTheme {
  const root =
    typeof document !== 'undefined' ? document.documentElement : null;
  const theme = resolveCanvasThemeFromCss(root);
  setCanvasTheme(theme);
  return theme;
}
