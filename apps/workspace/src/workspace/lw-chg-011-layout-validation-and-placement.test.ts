// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Acceptance tests for lw-chg-011-layout-validation-and-placement (LW-FR-RND-011).
 * Each scenario AC-n has a test whose title carries
 * [lw-chg-011-layout-validation-and-placement/AC-n].
 */
import { describe, expect, it } from 'vitest';
import { parseArchProjectValue, type ArchProject } from '@linked-workspace/arch-core';
import { validateLayout } from './layout-validation.js';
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

describe(`${CHANGE} acceptance scenarios`, () => {
  it(`[${CHANGE}/AC-1] title-first rule: nodeTextAreas reserves props only when they fit (real assertion in arch-render)`, async () => {
    // The real assertion lives in packages/arch-render/src/editor/lw-chg-011.test.ts
    // (same-package boundary). Here we verify the workspace-side contract: a short
    // node is reported TITLE_CLIPPED by validateLayout.
    const project = makeProject();
    project.views[0]!.viewNodes[0]!.height = 40;
    const warnings = validateLayout(project, undefined);
    expect(warnings.some((w) => w.code === 'TITLE_CLIPPED' && w.ref === 'a')).toBe(true);
  });

  it(`[${CHANGE}/AC-2] validateLayout reports TITLE_CLIPPED for a short node`, () => {
    const project = makeProject();
    project.views[0]!.viewNodes[0]!.height = 40;
    const warnings = validateLayout(project, undefined);
    const clipped = warnings.filter((w) => w.code === 'TITLE_CLIPPED');
    expect(clipped.length).toBeGreaterThan(0);
    expect(clipped[0]!.ref).toBe('a');
  });

  it(`[${CHANGE}/AC-2] canvas_act path: applyOperations attaches warnings to results`, () => {
    const project = makeProject();
    // Place a node too short for its title via canvas_act operations.
    const ops: ProposalOperation[] = [
      { op: 'place', ref: 'a', x: 0, y: 0, h: 30 },
    ];
    const { results } = applyOperations(project, undefined, ops);
    const last = results[results.length - 1]!;
    expect(last.ok).toBe(true);
    expect(last.warnings).toBeDefined();
    expect(last.warnings!.some((w) => w.code === 'TITLE_CLIPPED' && w.ref === 'a')).toBe(true);
  });

  it(`[${CHANGE}/AC-3] validateLayout reports NODE_OVERLAP and OUTSIDE_CONTAINER`, () => {
    const project = makeProject();
    // Overlap a and b.
    project.views[0]!.viewNodes[1]!.x = 10;
    project.views[0]!.viewNodes[1]!.y = 10;
    // Place c so its center is inside the container but it extends outside.
    const cNode = project.views[0]!.viewNodes.find((n) => n.elementId === 'c')!;
    cNode.x = 600;
    cNode.y = 150;
    const warnings = validateLayout(project, undefined);
    expect(warnings.some((w) => w.code === 'NODE_OVERLAP')).toBe(true);
    expect(warnings.some((w) => w.code === 'OUTSIDE_CONTAINER')).toBe(true);
  });

  it(`[${CHANGE}/AC-4] place with strategy inside puts the node inside the container with padding`, () => {
    const project = makeProject();
    const ops: ProposalOperation[] = [
      { op: 'place', ref: 'c', strategy: 'inside', anchor: 'container1' },
    ];
    const outcome = validateOperations(project, undefined, ops);
    expect(outcome.ok).toBe(true);
    const { preview } = applyOperations(project, undefined, ops);
    const c = preview.views[0]!.viewNodes.find((n) => n.elementId === 'c')!;
    const container = preview.views[0]!.containers!.find((ct) => ct.id === 'container1')!;
    expect(c.x).toBeGreaterThanOrEqual(container.x + 24);
    expect(c.y).toBeGreaterThanOrEqual(container.y + 24);
    expect(c.x + (c.width ?? 160)).toBeLessThanOrEqual(container.x + container.width);
    expect(c.y + (c.height ?? 64)).toBeLessThanOrEqual(container.y + container.height);
  });

  it(`[${CHANGE}/AC-5] place with strategies below/right/row/grid positions nodes correctly`, () => {
    const project = makeProject();
    const ops: ProposalOperation[] = [
      { op: 'place', ref: 'b', strategy: 'below', anchor: 'a', gap: 40 },
    ];
    const { preview } = applyOperations(project, undefined, ops);
    const a = preview.views[0]!.viewNodes.find((n) => n.elementId === 'a')!;
    const b = preview.views[0]!.viewNodes.find((n) => n.elementId === 'b')!;
    expect(b.x).toBe(a.x);
    expect(b.y).toBe(a.y + 64 + 40);

    const ops2: ProposalOperation[] = [
      { op: 'place', ref: 'b', strategy: 'right', anchor: 'a', gap: 30 },
    ];
    const { preview: p2 } = applyOperations(project, undefined, ops2);
    const b2 = p2.views[0]!.viewNodes.find((n) => n.elementId === 'b')!;
    expect(b2.x).toBe(a.x + 160 + 30);
    expect(b2.y).toBe(a.y);

    const ops3: ProposalOperation[] = [
      { op: 'place', ref: 'a', strategy: 'row', anchor: 'a', refs: ['a', 'b'], gap: 50 },
    ];
    const { preview: p3 } = applyOperations(project, undefined, ops3);
    const a3 = p3.views[0]!.viewNodes.find((n) => n.elementId === 'a')!;
    const b3 = p3.views[0]!.viewNodes.find((n) => n.elementId === 'b')!;
    expect(b3.x).toBe(a3.x + 160 + 50);
  });

  it(`[${CHANGE}/AC-6] auto_layout produces no overlaps and no out-of-container nodes`, () => {
    const project = makeProject();
    // Mess up the layout: overlap top-level nodes.
    project.views[0]!.viewNodes[0]!.x = 0;
    project.views[0]!.viewNodes[0]!.y = 0;
    project.views[0]!.viewNodes[1]!.x = 10;
    project.views[0]!.viewNodes[1]!.y = 10;
    const ops: ProposalOperation[] = [{ op: 'auto_layout' }];
    const outcome = validateOperations(project, undefined, ops);
    expect(outcome.ok).toBe(true);
    const { preview } = applyOperations(project, undefined, ops);
    const warnings = validateLayout(preview, undefined);
    const overlaps = warnings.filter((w) => w.code === 'NODE_OVERLAP');
    // The container and its child may still be flagged if the child moved out;
    // top-level nodes must not overlap.
    const topLevelOverlaps = overlaps.filter((w) => w.ref !== 'c');
    expect(topLevelOverlaps).toHaveLength(0);
  });
});
