// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-021 AC-2 (F4): export bounds respect actual node/frame sizes.
 * lw-chg-021 AC-3 (F5): view.containers render as GROUPING frames, mixed with
 * GROUPING elements without double frames.
 */
import { describe, expect, it } from 'vitest';
import type { ArchProject, RenderView } from '@linked-workspace/arch-core';
import { computeDiagramExportLayout } from './export.js';
import { resolveRenderModel } from './render-view.js';

describe('lw-chg-021 export bounds', () => {
  it('[lw-chg-021-agent-dogfooding-fixes/AC-2] wide and tall nodes and frames fit the export canvas', () => {
    const spec = {
      nodes: [
        { id: 'wide', x: 100, y: 100, width: 400, height: 80 },
        { id: 'tall', x: 600, y: 100, width: 160, height: 300 },
        { id: 'frame', x: 0, y: 0, width: 900, height: 500 },
      ],
      edges: [],
    } as unknown as RenderView;
    const layout = computeDiagramExportLayout(spec);
    expect(layout.width).toBeGreaterThanOrEqual(900 + 80);
    expect(layout.height).toBeGreaterThanOrEqual(500 + 80);
    expect(layout.viewport.offsetX).toBe(40);
    expect(layout.viewport.offsetY).toBe(40);
  });
});

function projectWith(containers: ArchProject['views'][number]['containers'], groupingElement: boolean): ArchProject {
  const elements: ArchProject['elements'] = [
    { id: 'a', type: 'APPLICATION_COMPONENT', name: 'A' },
  ];
  if (groupingElement) elements.push({ id: 'g', type: 'GROUPING', name: 'Domain' });
  const viewNodes: ArchProject['views'][number]['viewNodes'] = [{ elementId: 'a', x: 40, y: 40 }];
  if (groupingElement) viewNodes.push({ elementId: 'g', x: 20, y: 20, width: 700, height: 450 });
  return {
    name: 'containers',
    elements,
    relations: [],
    views: [{ id: 'default', name: 'D', viewNodes, viewEdges: [], containers }],
  } as ArchProject;
}

describe('lw-chg-021 containers as frames', () => {
  it('[lw-chg-021-agent-dogfooding-fixes/AC-3] view.containers become GROUPING frames with their bounds', () => {
    const spec = resolveRenderModel(projectWith([{ id: 'c1', label: 'Core', x: 0, y: 0, width: 600, height: 400 }], false), 'default');
    const frame = spec.nodes.find((n) => n.id === 'containerframe:default:c1');
    expect(frame).toBeDefined();
    expect(frame?.type).toBe('GROUPING');
    expect(frame?.title).toBe('Core');
    expect(frame?.width).toBe(600);
    expect(frame?.height).toBe(400);
  });

  it('[lw-chg-021-agent-dogfooding-fixes/AC-3] containers and GROUPING elements coexist without double frames', () => {
    const spec = resolveRenderModel(projectWith([{ id: 'c1', label: 'Core', x: 0, y: 0, width: 600, height: 400 }], true), 'default');
    const groupings = spec.nodes.filter((n) => n.type === 'GROUPING');
    expect(groupings).toHaveLength(2);
    expect(new Set(groupings.map((n) => n.id)).size).toBe(2);
  });
});
