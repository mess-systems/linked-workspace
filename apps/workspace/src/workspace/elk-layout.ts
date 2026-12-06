// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The layout command of LW-FR-EDT-007: elkjs layered, left to right, with the
 * same spacing the editor uses. `auto_layout` calls this once per container.
 */
import ELKModule from 'elkjs/lib/elk.bundled.js';

type ElkGraphNode = {
  id: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  layoutOptions?: Record<string, string>;
  children?: ElkGraphNode[];
  edges?: { id: string; sources: string[]; targets: string[] }[];
};

const ELK = ELKModule as unknown as new () => { layout(graph: ElkGraphNode): Promise<ElkGraphNode> };

export type LayoutBox = { id: string; width: number; height: number };
export type LayoutEdge = { id: string; source: string; target: string };

/** Place `nodes` with the editor layout command. Coordinates are local, from 0. */
export async function layoutBoxes(nodes: LayoutBox[], edges: LayoutEdge[]): Promise<Map<string, { x: number; y: number }>> {
  const placed = new Map<string, { x: number; y: number }>();
  if (nodes.length === 0) return placed;
  if (nodes.length === 1) {
    placed.set(nodes[0]!.id, { x: 0, y: 0 });
    return placed;
  }
  const ids = new Set(nodes.map((n) => n.id));
  const elk = new ELK();
  const res = await elk.layout({
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': 'RIGHT',
      'elk.spacing.nodeNode': '48',
      'elk.layered.spacing.nodeNodeBetweenLayers': '96',
    },
    children: nodes.map((n) => ({ id: n.id, width: n.width, height: n.height })),
    edges: edges
      .filter((e) => ids.has(e.source) && ids.has(e.target) && e.source !== e.target)
      .map((e) => ({ id: e.id, sources: [e.source], targets: [e.target] })),
  });
  for (const child of res.children ?? []) {
    if (typeof child.x === 'number' && typeof child.y === 'number') {
      placed.set(child.id, { x: child.x, y: child.y });
    }
  }
  for (const n of nodes) {
    if (!placed.has(n.id)) placed.set(n.id, { x: 0, y: 0 });
  }
  return placed;
}
