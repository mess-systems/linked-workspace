// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Acceptance tests for lw-chg-011-layout-validation-and-placement (LW-FR-RND-011).
 * AC-1 is the title-first draw rule in arch-render. AC-2, AC-3, AC-5 and AC-6
 * go through canvas_act in lw-chg-011-mcp.test.ts. The cases here drive placement.
 */
import { describe, expect, it } from 'vitest';
import { parseArchProjectValue, type ArchProject } from '@linked-workspace/arch-core';
import { applyOperations, validateOperations } from './canvas-ops.js';
import type { ProposalOperation } from './proposals.js';

const CHANGE = 'lw-chg-011-layout-validation-and-placement';

function makeProject(): ArchProject {
  return parseArchProjectValue({
    name: 'test',
    elements: [
      { id: 'a', type: 'APPLICATION_COMPONENT', name: 'Alpha' },
      { id: 'b', type: 'APPLICATION_COMPONENT', name: 'Beta' },
      { id: 'c', type: 'APPLICATION_COMPONENT', name: 'Gamma' },
      { id: 'container1', type: 'GROUPING', name: 'Container' },
    ],
    relations: [],
    views: [{
      id: 'default',
      name: 'Default',
      containers: [{ id: 'container1', label: 'Container', x: 400, y: 0, width: 300, height: 200 }],
      viewNodes: [
        { elementId: 'a', x: 0, y: 0, width: 160, height: 64 },
        { elementId: 'b', x: 200, y: 0, width: 160, height: 64 },
        { elementId: 'c', x: 420, y: 20, width: 160, height: 64 },
      ],
      viewEdges: [],
    }],
  });
}

function rectsOverlap(
  a: { x: number; y: number; width?: number; height?: number },
  b: { x: number; y: number; width?: number; height?: number },
): boolean {
  const aw = a.width ?? 160;
  const ah = a.height ?? 64;
  const bw = b.width ?? 160;
  const bh = b.height ?? 64;
  return a.x < b.x + bw && a.x + aw > b.x && a.y < b.y + bh && a.y + ah > b.y;
}

describe(`${CHANGE} acceptance scenarios`, () => {
  it(`[${CHANGE}/AC-4] place with strategy inside puts the node inside the container with padding`, async () => {
    const project = makeProject();
    const ops: ProposalOperation[] = [
      { op: 'place', ref: 'c', strategy: 'inside', anchor: 'container1' },
    ];
    const outcome = validateOperations(project, undefined, ops);
    expect(outcome.ok).toBe(true);
    const { preview } = await applyOperations(project, undefined, ops);
    const c = preview.views[0]!.viewNodes.find((n) => n.elementId === 'c')!;
    const container = preview.views[0]!.containers!.find((ct) => ct.id === 'container1')!;
    expect(c.x).toBeGreaterThanOrEqual(container.x + 24);
    expect(c.y).toBeGreaterThanOrEqual(container.y + 24);
    expect(c.x + (c.width ?? 160)).toBeLessThanOrEqual(container.x + container.width);
    expect(c.y + (c.height ?? 64)).toBeLessThanOrEqual(container.y + container.height);
  });

  it(`[${CHANGE}/AC-4] place inside a 100 by 60 container enlarges it and keeps the node inside`, async () => {
    const project = makeProject();
    const container = project.views[0]!.containers!.find((ct) => ct.id === 'container1')!;
    container.width = 100;
    container.height = 60;
    const ops: ProposalOperation[] = [
      { op: 'place', ref: 'c', strategy: 'inside', anchor: 'container1' },
    ];
    const { preview } = await applyOperations(project, undefined, ops);
    const c = preview.views[0]!.viewNodes.find((n) => n.elementId === 'c')!;
    const host = preview.views[0]!.containers!.find((ct) => ct.id === 'container1')!;
    expect(c.x).toBeGreaterThanOrEqual(host.x);
    expect(c.y).toBeGreaterThanOrEqual(host.y);
    expect(c.x + (c.width ?? 160)).toBeLessThanOrEqual(host.x + host.width);
    expect(c.y + (c.height ?? 64)).toBeLessThanOrEqual(host.y + host.height);
    expect(host.width).toBeGreaterThan(100);
    expect(host.height).toBeGreaterThan(60);
  });

  it(`[${CHANGE}/AC-4] a second node placed inside does not overlap the first`, async () => {
    const project = makeProject();
    const container = project.views[0]!.containers!.find((ct) => ct.id === 'container1')!;
    container.x = 0;
    container.y = 0;
    container.width = 100;
    container.height = 60;
    const ops: ProposalOperation[] = [
      { op: 'place', ref: 'a', strategy: 'inside', anchor: 'container1' },
      { op: 'place', ref: 'b', strategy: 'inside', anchor: 'container1' },
    ];
    const { preview } = await applyOperations(project, undefined, ops);
    const a = preview.views[0]!.viewNodes.find((n) => n.elementId === 'a')!;
    const b = preview.views[0]!.viewNodes.find((n) => n.elementId === 'b')!;
    expect(rectsOverlap(a, b)).toBe(false);
  });

  it(`[${CHANGE}/AC-5] place with strategies below/right/row positions nodes on the first free slot`, async () => {
    const project = makeProject();
    const ops: ProposalOperation[] = [
      { op: 'place', ref: 'b', strategy: 'below', anchor: 'a', gap: 40 },
    ];
    const { preview } = await applyOperations(project, undefined, ops);
    const a = preview.views[0]!.viewNodes.find((n) => n.elementId === 'a')!;
    const b = preview.views[0]!.viewNodes.find((n) => n.elementId === 'b')!;
    expect(b.x).toBe(a.x);
    expect(b.y).toBe(a.y + 64 + 40);

    const ops2: ProposalOperation[] = [
      { op: 'place', ref: 'b', strategy: 'right', anchor: 'a', gap: 30 },
    ];
    const { preview: p2 } = await applyOperations(project, undefined, ops2);
    const b2 = p2.views[0]!.viewNodes.find((n) => n.elementId === 'b')!;
    expect(b2.x).toBe(a.x + 160 + 30);
    expect(b2.y).toBe(a.y);

    const ops3: ProposalOperation[] = [
      { op: 'place', ref: 'a', strategy: 'row', anchor: 'a', refs: ['a', 'b'], gap: 50 },
    ];
    const { preview: p3 } = await applyOperations(project, undefined, ops3);
    const a3 = p3.views[0]!.viewNodes.find((n) => n.elementId === 'a')!;
    const b3 = p3.views[0]!.viewNodes.find((n) => n.elementId === 'b')!;
    expect(b3.x).toBe(a3.x + 160 + 50);
  });
});
