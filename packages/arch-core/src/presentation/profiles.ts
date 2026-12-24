// SPDX-License-Identifier: AGPL-3.0-only
import { z } from 'zod';
import type { ArchAspect } from '../schema/arch-types.js';
import {
  DEFAULT_ASPECT_PRESENTATION,
  archIconSchema,
  edgeRoutingSchema,
  nodeKindSchema,
  type ArchIcon,
  type EdgeRouting,
  type NodeKind,
} from './vocabulary.js';

/**
 * Presentation profile (ADR-022 layer L2), lw-chg-032 P7.2 (ADR-022 step 2).
 *
 * A profile is a named set of rules mapping element type, aspect or relation
 * type to a node/edge style. Profiles live inside `.archjson` at project level
 * under `presentationProfiles`; a view references one with `profileId`.
 * Rules are keyed by type first, aspect second, default last; the lookup is
 * per field, so a type rule may set only `fill` while the aspect rule still
 * provides `stroke`.
 *
 * Resolution cascade (design.md G.1), per field:
 * per-viewNode override -> view `presentationDefaults` -> project
 * `presentationDefaults` -> project `aspectPresentation[aspect]` -> profile
 * rule (type -> aspect -> default) -> built-in fallback
 * (`DEFAULT_ASPECT_PRESENTATION[aspect]`).
 *
 * lw-chg-032 P7.4 (ADR-022 step 4): the theme tokens are part of the profile
 * (`theme` below). The renderer no longer reads a global theme singleton; it
 * receives the resolved presentation (theme + profile) by argument. Token
 * precedence: built-in light defaults <- profile `theme` tokens <- a
 * caller-supplied theme (the live UI resolves its CSS tokens and passes them
 * through the render call chain, so the light/dark toggle keeps working).
 *
 * This module deliberately imports nothing at runtime from `../arch-project.js`
 * (the wire-format module imports this module); resolver inputs are structural.
 */

/* ------------------------------------------------------------------ */
/* Canvas theme tokens (ADR-022 L2: "plus the theme tokens")           */
/* ------------------------------------------------------------------ */

/** Line style tokens for one flow value (colour, dash pattern, stroke width). */
export const flowStyleTokensSchema = z.object({
  color: z.string(),
  /** Dash pattern in world units; empty array = solid line. */
  dash: z.array(z.number()),
  width: z.number().positive(),
});

const layerTokensSchema = z.object({
  stroke: z.string(),
  fill: z.string(),
});

const layerTokensOverrideSchema = layerTokensSchema.partial();
const flowStyleTokensOverrideSchema = flowStyleTokensSchema.partial();

/** Scalar (non-nested) theme token keys. */
const SCALAR_THEME_TOKENS = [
  'bgCanvas',
  'bgSurface',
  'bgSubtle',
  'textPrimary',
  'textSecondary',
  'textInverse',
  'textAccent',
  'textLink',
  'borderDefault',
  'borderStrong',
  'brandSignal',
  'grid',
  'selection',
  'labelOnNode',
  'labelMuted',
  'handle',
  'danger',
  'ok',
  'legendBg',
  'legendBorder',
] as const;

/** Full canvas theme token set handed to the renderer (ADR-022 L3 input). */
export const canvasThemeSchema = z.object({
  bgCanvas: z.string(),
  bgSurface: z.string(),
  bgSubtle: z.string(),
  textPrimary: z.string(),
  textSecondary: z.string(),
  textInverse: z.string(),
  textAccent: z.string(),
  textLink: z.string(),
  borderDefault: z.string(),
  borderStrong: z.string(),
  brandSignal: z.string(),
  grid: z.string(),
  selection: z.string(),
  labelOnNode: z.string(),
  labelMuted: z.string(),
  handle: z.string(),
  danger: z.string(),
  ok: z.string(),
  legendBg: z.string(),
  legendBorder: z.string(),
  layer: z.object({
    business: layerTokensSchema,
    application: layerTokensSchema,
    technology: layerTokensSchema,
    common: layerTokensSchema,
    strategy: layerTokensSchema,
    implementation: layerTokensSchema,
    composite: layerTokensSchema,
    motivation: layerTokensSchema,
  }),
  flow: z.object({
    read: flowStyleTokensSchema,
    write: flowStyleTokensSchema,
    control: flowStyleTokensSchema,
    data: flowStyleTokensSchema,
    async: flowStyleTokensSchema,
    feedback: flowStyleTokensSchema,
  }),
});
export type CanvasTheme = z.infer<typeof canvasThemeSchema>;

/** Partial theme tokens a profile may set (every field optional, nested too). */
export const canvasThemeOverrideSchema = z.object({
  bgCanvas: z.string().optional(),
  bgSurface: z.string().optional(),
  bgSubtle: z.string().optional(),
  textPrimary: z.string().optional(),
  textSecondary: z.string().optional(),
  textInverse: z.string().optional(),
  textAccent: z.string().optional(),
  textLink: z.string().optional(),
  borderDefault: z.string().optional(),
  borderStrong: z.string().optional(),
  brandSignal: z.string().optional(),
  grid: z.string().optional(),
  selection: z.string().optional(),
  labelOnNode: z.string().optional(),
  labelMuted: z.string().optional(),
  handle: z.string().optional(),
  danger: z.string().optional(),
  ok: z.string().optional(),
  legendBg: z.string().optional(),
  legendBorder: z.string().optional(),
  layer: z
    .object({
      business: layerTokensOverrideSchema.optional(),
      application: layerTokensOverrideSchema.optional(),
      technology: layerTokensOverrideSchema.optional(),
      common: layerTokensOverrideSchema.optional(),
      strategy: layerTokensOverrideSchema.optional(),
      implementation: layerTokensOverrideSchema.optional(),
      composite: layerTokensOverrideSchema.optional(),
      motivation: layerTokensOverrideSchema.optional(),
    })
    .optional(),
  flow: z
    .object({
      read: flowStyleTokensOverrideSchema.optional(),
      write: flowStyleTokensOverrideSchema.optional(),
      control: flowStyleTokensOverrideSchema.optional(),
      data: flowStyleTokensOverrideSchema.optional(),
      async: flowStyleTokensOverrideSchema.optional(),
      feedback: flowStyleTokensOverrideSchema.optional(),
    })
    .optional(),
});
export type CanvasThemeOverride = z.infer<typeof canvasThemeOverrideSchema>;

/** Light-theme brand tokens — same hex as brand tokens/tokens.css primitives (no invented colours). */
export const LIGHT_CANVAS_THEME: CanvasTheme = {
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
    common: { stroke: '#424A53', fill: '#FFFFFF' },
    strategy: { stroke: '#424A53', fill: '#FFFFFF' },
    implementation: { stroke: '#424A53', fill: '#FFFFFF' },
    composite: { stroke: '#424A53', fill: '#FFFFFF' },
    motivation: { stroke: '#424A53', fill: '#FFFFFF' },
  },
  flow: {
    read: { color: '#59636E', dash: [], width: 1.5 },
    write: { color: '#B5341A', dash: [], width: 1.6 },
    control: { color: '#0B5CAD', dash: [], width: 1.6 },
    data: { color: '#2E7D5B', dash: [], width: 1.6 },
    async: { color: '#8A5A12', dash: [4, 4], width: 1.6 },
    feedback: { color: '#818B98', dash: [2, 4], width: 1.4 },
  },
};

/** Dark-theme brand tokens (ink-850 surface, ink-100/300 text). */
export const DARK_CANVAS_THEME: CanvasTheme = {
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
    common: { stroke: '#9AA4AF', fill: '#1A1E24' },
    strategy: { stroke: '#9AA4AF', fill: '#1A1E24' },
    implementation: { stroke: '#9AA4AF', fill: '#1A1E24' },
    composite: { stroke: '#9AA4AF', fill: '#1A1E24' },
    motivation: { stroke: '#9AA4AF', fill: '#1A1E24' },
  },
  flow: {
    read: { color: '#818B98', dash: [], width: 1.5 },
    write: { color: '#FF7A5C', dash: [], width: 1.6 },
    control: { color: '#6CB6FF', dash: [], width: 1.6 },
    data: { color: '#3FB27F', dash: [], width: 1.6 },
    async: { color: '#E3A548', dash: [4, 4], width: 1.6 },
    feedback: { color: '#818B98', dash: [2, 4], width: 1.4 },
  },
};

const THEME_ASPECTS = ['business', 'application', 'technology', 'motivation', 'common', 'strategy', 'implementation', 'composite'] as const;
const THEME_FLOWS = ['read', 'write', 'control', 'data', 'async', 'feedback'] as const;

/** Deep copy of a theme (fresh nested objects and dash arrays). */
export function cloneCanvasTheme(theme: CanvasTheme): CanvasTheme {
  return {
    ...theme,
    layer: {
      business: { ...theme.layer.business },
      application: { ...theme.layer.application },
      technology: { ...theme.layer.technology },
      common: { ...theme.layer.common },
      strategy: { ...theme.layer.strategy },
      implementation: { ...theme.layer.implementation },
      composite: { ...theme.layer.composite },
      motivation: { ...theme.layer.motivation },
    },
    flow: {
      read: { ...theme.flow.read, dash: [...theme.flow.read.dash] },
      write: { ...theme.flow.write, dash: [...theme.flow.write.dash] },
      control: { ...theme.flow.control, dash: [...theme.flow.control.dash] },
      data: { ...theme.flow.data, dash: [...theme.flow.data.dash] },
      async: { ...theme.flow.async, dash: [...theme.flow.async.dash] },
      feedback: { ...theme.flow.feedback, dash: [...theme.flow.feedback.dash] },
    },
  };
}

/** Apply partial theme tokens over a full theme, per field. */
function applyThemeTokens(base: CanvasTheme, tokens: CanvasThemeOverride): CanvasTheme {
  const out = cloneCanvasTheme(base);
  for (const key of SCALAR_THEME_TOKENS) {
    const value = tokens[key];
    if (value !== undefined) out[key] = value;
  }
  for (const aspect of THEME_ASPECTS) {
    const layer = tokens.layer?.[aspect];
    if (layer?.stroke !== undefined) out.layer[aspect].stroke = layer.stroke;
    if (layer?.fill !== undefined) out.layer[aspect].fill = layer.fill;
  }
  for (const flow of THEME_FLOWS) {
    const style = tokens.flow?.[flow];
    if (!style) continue;
    if (style.color !== undefined) out.flow[flow].color = style.color;
    if (style.dash !== undefined) out.flow[flow].dash = [...style.dash];
    if (style.width !== undefined) out.flow[flow].width = style.width;
  }
  return out;
}

/**
 * Effective canvas theme for a render pass (lw-chg-032 P7.4): built-in light
 * defaults, then the profile's `theme` tokens, then a caller-supplied theme
 * (full token set, e.g. resolved from the live document CSS) which wins per
 * field. The renderer receives the result by argument; no global state.
 */
export function resolveCanvasTheme(
  profile?: PresentationProfile,
  override?: CanvasTheme,
): CanvasTheme {
  if (override) return cloneCanvasTheme(override);
  const base = cloneCanvasTheme(LIGHT_CANVAS_THEME);
  return profile?.theme ? applyThemeTokens(base, profile.theme) : base;
}

/** Node style rule inside a profile (ADR-022 L2 `NodeStyle`). */
export const nodeStyleRuleSchema = z.object({
  kind: nodeKindSchema.optional(),
  fill: z.string().optional(),
  stroke: z.string().optional(),
  icon: archIconSchema.nullable().optional(),
  fontSize: z.number().positive().optional(),
});
export type NodeStyleRule = z.infer<typeof nodeStyleRuleSchema>;

/** Edge style rule inside a profile (ADR-022 L2 `EdgeStyle`). */
export const edgeStyleRuleSchema = z.object({
  color: z.string().optional(),
  /** Dash pattern in world units; empty array = solid line. */
  dash: z.array(z.number()).optional(),
  width: z.number().positive().optional(),
  routing: edgeRoutingSchema.optional(),
  cornerRadius: z.number().min(0).optional(),
});
export type EdgeStyleRule = z.infer<typeof edgeStyleRuleSchema>;

export const presentationProfileSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  /**
   * Theme tokens (ADR-022 L2, lw-chg-032 P7.4). Optional and partial: unset
   * tokens resolve from the built-in light defaults, and a caller-supplied
   * theme (render option) wins per field over the profile tokens.
   */
  theme: canvasThemeOverrideSchema.optional(),
  nodes: z
    .object({
      /** Rules keyed by element type (highest precedence inside the profile). */
      types: z.record(z.string(), nodeStyleRuleSchema).optional(),
      /** Rules keyed by aspect. */
      aspects: z.record(z.string(), nodeStyleRuleSchema).optional(),
      /** Last rule inside the profile. */
      default: nodeStyleRuleSchema.optional(),
    })
    .optional(),
  edges: z
    .object({
      /** Rules keyed by relation type. */
      types: z.record(z.string(), edgeStyleRuleSchema).optional(),
      /** Rules keyed by flow value (arrowhead style per flow, ADR-022 decision 3). */
      flows: z.record(z.string(), edgeStyleRuleSchema).optional(),
      default: edgeStyleRuleSchema.optional(),
      /**
       * EdgeRouter selector (lw-chg-032 P8.6, AC-52 / PRF-6, ADR-022 step 5):
       * the id of the router implementation the renderer registry maps this
       * profile to. Canvas drawing, hit testing and PNG/SVG export all resolve
       * the router through this field. Optional; when absent the renderer
       * default router (`grid`, the section-F orthogonal grid router) applies.
       */
      router: z.string().min(1).optional(),
    })
    .optional(),
});
export type PresentationProfile = z.infer<typeof presentationProfileSchema>;

/** Id of the built-in profile used when a view references no (or an unknown) profile. */
export const DEFAULT_PROFILE_ID = 'brand';

/**
 * Built-in profiles shipped with the application (ADR-022: at least two, to
 * prove swappability). `brand` is the current brand look: it carries the
 * aspect defaults and the light theme tokens explicitly, so the rendered
 * output is identical to the pre-profile cascade and theme singleton.
 * `plain` is a monochrome look without icons.
 */
export const BUILT_IN_PROFILES: PresentationProfile[] = [
  {
    id: 'brand',
    name: 'Brand',
    theme: cloneCanvasTheme(LIGHT_CANVAS_THEME),
    nodes: {
      aspects: {
        technology: { ...DEFAULT_ASPECT_PRESENTATION.technology },
        application: { ...DEFAULT_ASPECT_PRESENTATION.application },
        business: { ...DEFAULT_ASPECT_PRESENTATION.business },
        common: { ...DEFAULT_ASPECT_PRESENTATION.common },
        strategy: { ...DEFAULT_ASPECT_PRESENTATION.strategy },
        implementation: { ...DEFAULT_ASPECT_PRESENTATION.implementation },
        composite: { ...DEFAULT_ASPECT_PRESENTATION.composite },
        motivation: { ...DEFAULT_ASPECT_PRESENTATION.motivation },
      },
    },
  },
  {
    id: 'plain',
    name: 'Plain',
    nodes: {
      default: { kind: 'rect', fill: '#FFFFFF', stroke: '#424A53', icon: null },
    },
  },
];

/**
 * Profile for a view: the file profile or built-in with the referenced id,
 * else the default built-in. File profiles win over built-ins with the same
 * id, so a project can restyle a built-in name. An unknown `profileId` falls
 * back to the default built-in (the wire format stays lenient; the resolver
 * never fails on a stale reference).
 */
export function resolveProfile(
  profiles: PresentationProfile[] | undefined,
  profileId: string | undefined,
): PresentationProfile {
  const all = [...(profiles ?? []), ...BUILT_IN_PROFILES];
  const found = profileId !== undefined ? all.find((p) => p.id === profileId) : undefined;
  return found ?? BUILT_IN_PROFILES.find((p) => p.id === DEFAULT_PROFILE_ID)!;
}

/** Fully resolved node style handed to the renderer (ADR-022 L3 input). */
export type ResolvedNodeStyle = {
  kind: NodeKind;
  fill: string;
  stroke: string;
  icon: ArchIcon | null;
  fontSize?: number;
};

/** Structural override layer (viewNode, view/project presentationDefaults, aspect layer). */
export type NodeStyleOverride = {
  kind?: NodeKind;
  fill?: string;
  stroke?: string;
  icon?: ArchIcon | null;
  fontSize?: number;
};

export type ResolveNodeStyleInput = {
  /** Element type id (catalog type or view-only symbol type such as GROUPING). */
  elementType: string;
  aspect: ArchAspect;
  profile: PresentationProfile;
  viewNode?: NodeStyleOverride;
  viewDefaults?: NodeStyleOverride;
  projectDefaults?: NodeStyleOverride;
  aspectDefaults?: NodeStyleOverride;
};

/** First value that is not `undefined` (an explicit `null` counts as a value). */
function firstDefined<T>(values: (T | undefined)[]): T | undefined {
  for (const v of values) {
    if (v !== undefined) return v;
  }
  return undefined;
}

/** Profile rule for one field: type first, aspect second, default last. */
function profileRuleField(
  profile: PresentationProfile,
  elementType: string,
  aspect: ArchAspect,
): NodeStyleRule {
  const nodes = profile.nodes;
  if (!nodes) return {};
  const byType = nodes.types?.[elementType];
  const byAspect = nodes.aspects?.[aspect];
  const fallback = nodes.default;
  return {
    kind: byType?.kind ?? byAspect?.kind ?? fallback?.kind,
    fill: byType?.fill ?? byAspect?.fill ?? fallback?.fill,
    stroke: byType?.stroke ?? byAspect?.stroke ?? fallback?.stroke,
    icon: firstDefined([byType?.icon, byAspect?.icon, fallback?.icon]),
    fontSize: byType?.fontSize ?? byAspect?.fontSize ?? fallback?.fontSize,
  };
}

/**
 * Resolve the node style for one view node through the full cascade
 * (see the module doc). `icon` uses definedness (not nullishness): an
 * explicit `null` override means "no icon" and wins over lower layers.
 */
export function resolveNodeStyle(input: ResolveNodeStyleInput): ResolvedNodeStyle {
  const base = DEFAULT_ASPECT_PRESENTATION[input.aspect];
  const rule = profileRuleField(input.profile, input.elementType, input.aspect);
  const layers = [
    input.viewNode,
    input.viewDefaults,
    input.projectDefaults,
    input.aspectDefaults,
    rule,
  ];

  const first = <K extends keyof NodeStyleOverride>(key: K): NodeStyleOverride[K] | undefined => {
    for (const layer of layers) {
      if (layer?.[key] !== undefined) return layer[key];
    }
    return undefined;
  };

  const iconValue = first('icon');
  const resolved: ResolvedNodeStyle = {
    kind: first('kind') ?? base.kind,
    fill: first('fill') ?? base.fill,
    stroke: first('stroke') ?? base.stroke,
    // Definedness, not nullishness: an explicit null override means "no icon".
    icon: iconValue !== undefined ? iconValue : base.icon,
  };
  const fontSize = first('fontSize');
  if (fontSize !== undefined) resolved.fontSize = fontSize;
  return resolved;
}

/** Edge style rule for one edge: relation type first, flow second, default last. */
export function profileEdgeRule(
  profile: PresentationProfile,
  relationType: string | undefined,
  flow: string | undefined,
): EdgeStyleRule {
  const edges = profile.edges;
  if (!edges) return {};
  const byType = relationType !== undefined ? edges.types?.[relationType] : undefined;
  const byFlow = flow !== undefined ? edges.flows?.[flow] : undefined;
  const fallback = edges.default;
  return {
    color: byType?.color ?? byFlow?.color ?? fallback?.color,
    dash: byType?.dash ?? byFlow?.dash ?? fallback?.dash,
    width: byType?.width ?? byFlow?.width ?? fallback?.width,
    routing: byType?.routing ?? byFlow?.routing ?? fallback?.routing,
    cornerRadius: byType?.cornerRadius ?? byFlow?.cornerRadius ?? fallback?.cornerRadius,
  };
}
