// SPDX-License-Identifier: AGPL-3.0-only
import type { ArchRelationType, EdgeFlow } from '@linked-workspace/arch-core';
import { resolveFlowFromRelationType as resolveFlowFromRelationTypeImpl } from '@linked-workspace/arch-core';
import { getCanvasTheme, type CanvasTheme } from './theme.js';

/** Visual flow style for an edge: line color, dash pattern, and stroke width multiplier. */
export type FlowArrowStyle = {
  color: string;
  /** Dash pattern in world units; empty array = solid line. */
  dash: number[];
  /** Stroke width multiplier (multiplied by `viewport.scale`). */
  width: number;
};

export const DEFAULT_FLOW: EdgeFlow = 'read';

function stylesFromTheme(theme: CanvasTheme): Record<EdgeFlow, FlowArrowStyle> {
  return {
    read: theme.flow.read,
    write: theme.flow.write,
    control: theme.flow.control,
    data: theme.flow.data,
    async: theme.flow.async,
    feedback: theme.flow.feedback,
  };
}

/** Flow styles from the active canvas theme (CSS tokens in the UI; light brand fallback headless). */
export function getFlowArrowStyles(): Record<EdgeFlow, FlowArrowStyle> {
  return stylesFromTheme(getCanvasTheme());
}

/**
 * Live view of flow styles. Prefer {@link getFlowArrowStyles} in new code.
 * Kept for call sites that index `FLOW_ARROW_STYLES[flow]`.
 */
export const FLOW_ARROW_STYLES: Record<EdgeFlow, FlowArrowStyle> = new Proxy(
  {} as Record<EdgeFlow, FlowArrowStyle>,
  {
    get(_target, prop: string | symbol) {
      if (typeof prop !== 'string') return undefined;
      return getFlowArrowStyles()[prop as EdgeFlow];
    },
    ownKeys() {
      return Object.keys(getFlowArrowStyles());
    },
    getOwnPropertyDescriptor(_target, prop) {
      if (typeof prop !== 'string') return undefined;
      const value = getFlowArrowStyles()[prop as EdgeFlow];
      if (!value) return undefined;
      return { configurable: true, enumerable: true, value };
    },
  },
);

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
