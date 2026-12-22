// SPDX-License-Identifier: AGPL-3.0-only
import type { ArchRelationType, EdgeFlow } from '@linked-workspace/arch-core';
import { profileEdgeRule, resolveFlowFromRelationType as resolveFlowFromRelationTypeImpl } from '@linked-workspace/arch-core';
import type { ResolvedPresentation } from './theme.js';

/** Visual flow style for an edge: line color, dash pattern, and stroke width multiplier. */
export type FlowArrowStyle = {
  color: string;
  /** Dash pattern in world units; empty array = solid line. */
  dash: number[];
  /** Stroke width multiplier (multiplied by `viewport.scale`). */
  width: number;
};

export const DEFAULT_FLOW: EdgeFlow = 'read';

/**
 * Flow arrow style for an edge (lw-chg-032 P7.5, ADR-022 decision 3): the
 * arrowhead/line style rendered per flow value resolves from the profile
 * EdgeStyle keyed by flow (`profileEdgeRule`: relation type first, flow
 * second, profile default last), per field. Fields the profile does not set
 * fall back to the effective theme's flow tokens, so the built-in default
 * output is unchanged.
 */
export function resolveFlowArrowStyle(
  pres: ResolvedPresentation,
  relationType: string | undefined,
  flow: EdgeFlow,
): FlowArrowStyle {
  const rule = profileEdgeRule(pres.profile, relationType, flow);
  const fallback = pres.theme.flow[flow];
  return {
    color: rule.color ?? fallback.color,
    dash: rule.dash ?? fallback.dash,
    width: rule.width ?? fallback.width,
  };
}

/** Re-export the schema-side resolver so editor consumers don't import schema/. */
export const resolveFlowFromRelationType = resolveFlowFromRelationTypeImpl;

/** Final flow class for an edge: explicit override → relation-type default → `read`. */
export function resolveFlow(opts: {
  flow?: EdgeFlow;
  relationType?: ArchRelationType;
}): EdgeFlow {
  if (opts.flow) return opts.flow;
  if (opts.relationType) return resolveFlowFromRelationTypeImpl(opts.relationType);
  return DEFAULT_FLOW;
}
