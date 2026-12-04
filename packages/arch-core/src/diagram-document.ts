// SPDX-License-Identifier: AGPL-3.0-only
import type { RenderView } from './schema/render-model.js';
import { validateRenderView } from './schema/render-model.js';

export function emptyRenderView(): RenderView {
  return { nodes: [], edges: [] };
}

/** Validate unknown JSON as an in-memory render model (throws on Zod errors). */
export function parseRenderView(value: unknown): RenderView {
  return validateRenderView(value);
}

/**
 * Re-validate an in-memory render model (duplicate ids, dangling edges, etc.).
 * Use after applying incremental patches before persisting or syncing.
 */
export function revalidateSpec(spec: RenderView): RenderView {
  return validateRenderView({
    nodes: spec.nodes,
    edges: spec.edges,
  });
}
