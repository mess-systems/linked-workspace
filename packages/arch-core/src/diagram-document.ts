// SPDX-License-Identifier: AGPL-3.0-only
import type { DiagramSpec } from './schema/diagram-spec.js';
import { parseArchJsonValue } from './schema/diagram-spec.js';

export function emptyDiagramSpec(): DiagramSpec {
  return { nodes: [], edges: [] };
}

/** Parse and validate unknown JSON as a diagram (throws on Zod errors). */
export function parseDiagramSpec(value: unknown): DiagramSpec {
  return parseArchJsonValue(value);
}

/**
 * Re-validate an in-memory spec (duplicate ids, dangling edges, etc.).
 * Use after applying incremental patches before persisting or syncing.
 */
export function revalidateSpec(spec: DiagramSpec): DiagramSpec {
  return parseArchJsonValue({
    nodes: spec.nodes,
    edges: spec.edges,
  });
}
