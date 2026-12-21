// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-032 P4: edge styles — remove Curve, add Straight, schema validation.
 *
 * AC-1 (e2e, lw-chg-032-edge-styling.spec.ts): the control offers Elbow and Straight only.
 * AC-2: a file with `curved` fails validation; the message names orthogonal and straight.
 * AC-3: Straight draws one segment between the ports; clicking it selects the edge.
 * AC-4: a view without edgeRouting draws edges as Elbow (default orthogonal).
 * AC-5: no edge curve code or strings remain in the shipped sources.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { loadArchProject, type RenderNode, type RenderView } from '@linked-workspace/arch-core';
import { computeEdgePath, edgePathDistance } from './edge-geometry.js';
import { hitTestEdgeAtWorld } from './hit-test.js';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '../../../..');
const CHANGE = 'lw-chg-032-canvas-edges-palette-presentation';

const vp = { offsetX: 0, offsetY: 0, scale: 1 };

function node(id: string, x: number, y: number): RenderNode {
  return { id, type: 'APPLICATION_SERVICE', title: id, subtitle: '', x, y };
}

function projectWithRouting(routing: string): string {
  return JSON.stringify({
    name: 't',
    elements: [
      { id: 'a', type: 'NODE', name: 'A' },
      { id: 'b', type: 'NODE', name: 'B' },
    ],
    relations: [{ id: 'r1', type: 'SERVING', source: 'a', target: 'b' }],
    views: [
      {
        id: 'default',
        name: 'D',
        edgeRouting: routing,
        viewNodes: [
          { elementId: 'a', x: 0, y: 0 },
          { elementId: 'b', x: 300, y: 0 },
        ],
        viewEdges: [{ relationId: 'r1', routing }],
      },
    ],
  });
}

describe(`${CHANGE} P4 edge styles`, () => {
  it(`[${CHANGE}/AC-2] validation rejects curved and names orthogonal and straight`, () => {
    let message = '';
    try {
      loadArchProject(projectWithRouting('curved'));
    } catch (err) {
      message = err instanceof Error ? err.message : String(err);
    }
    expect(message).toContain('orthogonal');
    expect(message).toContain('straight');
    // The allowed values still validate.
    expect(() => loadArchProject(projectWithRouting('orthogonal'))).not.toThrow();
    expect(() => loadArchProject(projectWithRouting('straight'))).not.toThrow();
  });

  it(`[${CHANGE}/AC-3] straight draws one segment between the ports and the segment hit-tests`, () => {
    const a = node('a', 0, 0);
    const b = node('b', 400, 0);
    const path = computeEdgePath({ routing: 'straight' }, a, b, vp);
    expect(path?.kind).toBe('polyline');
    if (path?.kind !== 'polyline') return;
    // One segment: exactly two points, from the facing ports.
    expect(path.points).toHaveLength(2);
    expect(path.points[0]).toEqual({ x: 180, y: 40 });
    expect(path.points[1]).toEqual({ x: 400, y: 40 });
    // Label anchor at the midpoint.
    expect(path.labelX).toBe(290);
    expect(path.labelY).toBe(40);

    // Clicking the segment selects the edge (hit test uses the same path).
    const spec: RenderView = {
      nodes: [a, b],
      edges: [
        {
          id: 'r1',
          source: 'a',
          target: 'b',
          label: '',
          routing: 'straight',
        },
      ],
    };
    const hit = hitTestEdgeAtWorld(spec, vp, 290, 40);
    expect(hit?.id).toBe('r1');
    // A point far from the segment does not hit.
    expect(hitTestEdgeAtWorld(spec, vp, 290, 200)).toBeNull();
    expect(edgePathDistance(path, 290, 40)).toBe(0);
  });

  it(`[${CHANGE}/AC-4] a view without edgeRouting draws edges as Elbow`, () => {
    // No routing anywhere: computeEdgePath falls back to the orthogonal polyline.
    const path = computeEdgePath({}, node('a', 0, 0), node('b', 400, 200), vp);
    expect(path?.kind).toBe('polyline');
    if (path?.kind !== 'polyline') return;
    // Elbow segments are strictly horizontal/vertical.
    for (let i = 0; i < path.points.length - 1; i++) {
      const p = path.points[i]!;
      const q = path.points[i + 1]!;
      expect(p.x === q.x || p.y === q.y).toBe(true);
    }
  });

  it(`[${CHANGE}/AC-5] no edge curve code or strings remain in shipped sources`, () => {
    const scanRoots = [
      join(repoRoot, 'packages'),
      join(repoRoot, 'apps'),
      join(repoRoot, 'schemas'),
    ];
    const skipDirs = new Set(['node_modules', 'dist', '.git']);
    const offenders: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir)) {
        if (skipDirs.has(entry)) continue;
        const full = join(dir, entry);
        const st = statSync(full);
        if (st.isDirectory()) {
          walk(full);
          continue;
        }
        if (/\.(test|spec)\.ts$/.test(entry)) continue;
        if (!/\.(ts|json|html|css|mjs)$/.test(entry)) continue;
        const text = readFileSync(full, 'utf8');
        if (text.includes('curved') || text.includes('route.curve')) {
          offenders.push(full.replace(`${repoRoot}/`, ''));
        }
      }
    };
    for (const root of scanRoots) walk(root);
    expect(offenders).toEqual([]);

    // The edge path code itself carries no quadratic bezier kind any more.
    for (const rel of [
      'packages/arch-render/src/editor/edge-geometry.ts',
      'packages/arch-render/src/editor/edges.ts',
    ]) {
      expect(readFileSync(join(repoRoot, rel), 'utf8')).not.toContain('quadratic');
    }
  });
});
