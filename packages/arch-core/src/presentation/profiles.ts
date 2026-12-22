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
 * This module deliberately imports nothing at runtime from `../arch-project.js`
 * (the wire-format module imports this module); resolver inputs are structural.
 */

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
    })
    .optional(),
});
export type PresentationProfile = z.infer<typeof presentationProfileSchema>;

/** Id of the built-in profile used when a view references no (or an unknown) profile. */
export const DEFAULT_PROFILE_ID = 'brand';

/**
 * Built-in profiles shipped with the application (ADR-022: at least two, to
 * prove swappability). `brand` is the current brand look (it carries the
 * aspect defaults explicitly, so the rendered output is identical to the
 * pre-profile cascade); `plain` is a monochrome look without icons.
 */
export const BUILT_IN_PROFILES: PresentationProfile[] = [
  {
    id: 'brand',
    name: 'Brand',
    nodes: {
      aspects: {
        technology: { ...DEFAULT_ASPECT_PRESENTATION.technology },
        application: { ...DEFAULT_ASPECT_PRESENTATION.application },
        business: { ...DEFAULT_ASPECT_PRESENTATION.business },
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
