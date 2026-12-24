// SPDX-License-Identifier: AGPL-3.0-only
import { z } from 'zod';
import type { ArchAspect } from '../schema/arch-types.js';

/**
 * Presentation vocabulary (ADR-022 layer L2).
 *
 * lw-chg-032 P7.1 (ADR-022 step 1): moved out of the semantic catalog module
 * `schema/arch-types.ts` into this presentation module. Model modules under
 * `schema/` must not import from here (enforced by scripts/check-boundaries.ts);
 * the dependency direction is presentation -> schema, never the reverse.
 *
 * `EDGE_FLOWS` / `EdgeFlow` / `edgeFlowSchema` deliberately stay in
 * `schema/arch-types.ts`: ADR-022 decision 3 keeps `flow` a semantic property
 * of a relation type (`ARCH_RELATION_TYPES.flow`), so the semantic catalog
 * must not depend on the presentation layer for it.
 */

export const NODE_KINDS = [
  'rect',
  'cylinder',
  'hexagon',
  'document',
  'user_avatar',
  'pipe',
] as const;
export type NodeKind = (typeof NODE_KINDS)[number];
export const nodeKindSchema = z.enum(NODE_KINDS);

/** Edge path style: `orthogonal` = Manhattan elbows (default), `straight` = one segment between the ports. */
export const EDGE_ROUTINGS = ['orthogonal', 'straight'] as const;
export type EdgeRouting = (typeof EDGE_ROUTINGS)[number];
export const edgeRoutingSchema = z.enum(EDGE_ROUTINGS);

/** Auto = computed elbow/straight path; manual = stored interior waypoints. */
export const EDGE_ROUTING_MODES = ['auto', 'manual'] as const;
export type EdgeRoutingMode = (typeof EDGE_ROUTING_MODES)[number];
export const edgeRoutingModeSchema = z.enum(EDGE_ROUTING_MODES);

export const edgeWaypointSchema = z.object({
  x: z.number(),
  y: z.number(),
});
export type EdgeWaypoint = z.infer<typeof edgeWaypointSchema>;

/** Handle positions (world) captured when a manual route was last edited. */
export const edgeRouteAnchorsSchema = z.object({
  sx: z.number(),
  sy: z.number(),
  tx: z.number(),
  ty: z.number(),
});
export type EdgeRouteAnchors = z.infer<typeof edgeRouteAnchorsSchema>;

/** Decorative icon overlaid on rect-kind nodes (presentation layer). */
export type ArchIcon =
  | 'hexagon'
  | 'cylinder'
  | 'stack'
  | 'diamond'
  | 'lightning'
  | 'monitor'
  | 'cloud';

const ARCH_ICON_VALUES = [
  'hexagon',
  'cylinder',
  'stack',
  'diamond',
  'lightning',
  'monitor',
  'cloud',
] as const satisfies readonly ArchIcon[];

export const archIconSchema = z.enum(ARCH_ICON_VALUES);

/** Last-resort diagram defaults per aspect when view/project omit presentation. */
export type AspectPresentationDefaults = {
  kind: NodeKind;
  stroke: string;
  fill: string;
  icon: ArchIcon | null;
};

/** Light-theme brand defaults (mess.systems tokens). Live canvas may override via CSS theme. */
export const DEFAULT_ASPECT_PRESENTATION: Record<ArchAspect, AspectPresentationDefaults> = {
  technology: {
    kind: 'rect',
    stroke: '#2E7D5B',
    fill: '#FFFFFF',
    icon: null,
  },
  application: {
    kind: 'rect',
    stroke: '#0B5CAD',
    fill: '#FFFFFF',
    icon: null,
  },
  business: {
    kind: 'rect',
    stroke: '#8A5A12',
    fill: '#FFFFFF',
    icon: null,
  },
  common: {
    kind: 'rect',
    stroke: '#424A53',
    fill: '#FFFFFF',
    icon: null,
  },
  strategy: {
    kind: 'rect',
    stroke: '#424A53',
    fill: '#FFFFFF',
    icon: null,
  },
  implementation: {
    kind: 'rect',
    stroke: '#424A53',
    fill: '#FFFFFF',
    icon: null,
  },
  composite: {
    kind: 'rect',
    stroke: '#424A53',
    fill: '#FFFFFF',
    icon: null,
  },
  motivation: {
    kind: 'rect',
    stroke: '#424A53',
    fill: '#FFFFFF',
    icon: null,
  },
};
