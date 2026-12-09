// SPDX-License-Identifier: AGPL-3.0-only
/** Stable diagram id for a view composite symbol (matches schema validation ids). */
export function compositeDiagramId(viewId: string, compositeId: string): string {
  return `composite:${viewId}:${compositeId}`;
}

/** Backing rect for a `layoutMode: 'frame'` composite (drawn under member nodes). */
export function groupFrameDiagramId(viewId: string, compositeId: string): string {
  return `groupframe:${viewId}:${compositeId}`;
}

/** lw-chg-021 AC-3: backing rect for a `view.containers` entry, same GROUPING path. */
export function containerFrameDiagramId(viewId: string, containerId: string): string {
  return `containerframe:${viewId}:${containerId}`;
}

/**
 * Parse ids produced by `compositeDiagramId` / `groupFrameDiagramId`.
 * `compositeId` must not contain `:`.
 */
export function parseSyntheticCompositeDiagramId(
  diagramNodeId: string,
): { mode: 'bundle' | 'frame'; viewId: string; compositeId: string } | null {
  if (diagramNodeId.startsWith('groupframe:')) {
    const rest = diagramNodeId.slice('groupframe:'.length);
    const i = rest.indexOf(':');
    if (i <= 0 || i >= rest.length - 1) return null;
    return {
      mode: 'frame',
      viewId: rest.slice(0, i),
      compositeId: rest.slice(i + 1),
    };
  }
  if (diagramNodeId.startsWith('composite:')) {
    const rest = diagramNodeId.slice('composite:'.length);
    const i = rest.indexOf(':');
    if (i <= 0 || i >= rest.length - 1) return null;
    return {
      mode: 'bundle',
      viewId: rest.slice(0, i),
      compositeId: rest.slice(i + 1),
    };
  }
  return null;
}
