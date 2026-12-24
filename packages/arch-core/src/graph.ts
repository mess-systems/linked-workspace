// SPDX-License-Identifier: AGPL-3.0-only
import type { ArchProject, ArchRelation, ArchView } from './arch-project.js';
import { withGroupFrames } from './grouping.js';

export function whereUsed(project: ArchProject, elementId: string) {
  return project.views.filter(v => withGroupFrames(project, v).some(n => n.elementId === elementId));
}

type Direction = 'upstream' | 'downstream';
type Step = { id: string; direction: Direction; from: string; via: string };

// [impl->req~LW-FR-AGT-022~1] Traverse the semantic graph, independent of any
// placement. Keep non-tree edges between visited nodes in the generated view.
export function impactGraph(project: ArchProject, root: string, depth = Infinity,
  direction: Direction | 'both' = 'both', types?: ReadonlySet<string>) {
  const adjacency = new Map<string, Step[]>();
  function connect(r: ArchRelation, from: string, id: string, dir: Direction) {
    if (direction !== 'both' && direction !== dir) return;
    const steps = adjacency.get(from) ?? [];
    steps.push({ id, direction: dir, from, via: r.id });
    adjacency.set(from, steps);
  }
  const edges = project.relations.filter(r => !types || types.has(r.type));
  for (const r of edges) {
    connect(r, r.source, r.target, 'downstream');
    connect(r, r.target, r.source, 'upstream');
  }
  const visited = new Map([[root, 0]]);
  const steps: (Step & { hop: number })[] = [];
  for (const [id, hop] of visited) {
    if (hop >= depth) continue;
    for (const step of adjacency.get(id) ?? []) {
      if (visited.has(step.id)) continue;
      visited.set(step.id, hop + 1);
      steps.push({ ...step, hop: hop + 1 });
    }
  }
  const relations = edges.filter(r => visited.has(r.source) && visited.has(r.target));
  const rows = new Map<number, number>();
  const view: ArchView = {
    id: 'neighborhood', name: 'Neighborhood',
    viewNodes: [...visited].map(([elementId, column]) => {
      const row = rows.get(column) ?? 0;
      rows.set(column, row + 1);
      return { elementId, x: column * 260, y: row * 136 };
    }),
    viewEdges: relations.map(r => ({ relationId: r.id })),
  };
  return { steps, relations, view, visited };
}
