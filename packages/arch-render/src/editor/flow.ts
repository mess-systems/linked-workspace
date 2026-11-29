// SPDX-License-Identifier: AGPL-3.0-only
import type { ArchRelationType, EdgeFlow } from '../schema/arch-types.js';
import { resolveFlowFromRelationType as resolveFlowFromRelationTypeImpl } from '../schema/arch-types.js';

/** Visual flow style for an edge: line color, dash pattern, and stroke width multiplier. */
export type FlowArrowStyle = {
  color: string;
  /**
   * Dash pattern in *world* units; pass through `viewport.scale` at draw time.
   * Empty array = solid line. Matches today's `#334155` SERVING grey.
   */
  dash: number[];
  /** Stroke width multiplier (multiplied by `viewport.scale`). */
  width: number;
};

export const DEFAULT_FLOW: EdgeFlow = 'read';

/**
 * Map every {@link EdgeFlow} class to a renderable arrow style.
 *
 * `read` keeps the existing v1 grey (`#334155`) so v1 edges (which migrate to
 * relation type `SERVING` → flow `read`) render byte-identically.
 */
export const FLOW_ARROW_STYLES: Record<EdgeFlow, FlowArrowStyle> = {
  read: { color: '#334155', dash: [], width: 1.5 },
  write: { color: '#fb7185', dash: [], width: 1.6 },
  control: { color: '#a78bfa', dash: [], width: 1.6 },
  data: { color: '#34d399', dash: [], width: 1.6 },
  async: { color: '#fbbf24', dash: [4, 4], width: 1.6 },
  feedback: { color: '#94a3b8', dash: [2, 4], width: 1.4 },
};

/** Re-export the schema-side resolver so editor consumers don't import schema/. */
export const resolveFlowFromRelationType = resolveFlowFromRelationTypeImpl;

/** Final flow class for an edge: explicit override → relation-type default → `read`. */
export function resolveFlow(opts: {
  flow?: EdgeFlow;
  relationType?: ArchRelationType;
}): EdgeFlow {
  if (opts.flow) return opts.flow;
  if (opts.relationType) return resolveFlowFromRelationType(opts.relationType);
  return DEFAULT_FLOW;
}
