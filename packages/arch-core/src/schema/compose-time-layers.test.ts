// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { composeTimeLayeredProject } from './compose-time-layers.js';
import { parseArchProject } from './arch-project.js';
import {
  computeCompareGhostDiagramSpec,
  computePositionGhostNodes,
  resolveRenderModelWithTimeLayers,
} from '../../../arch-render/src/editor/time-layer-resolve.js';

const here = dirname(fileURLToPath(import.meta.url));
const fixturePath = join(here, '../../../../tools/fixtures/arch-diagram/time-layers.archjson');

describe('time layers', () => {
  it('compose applies patches and view layout in order', () => {
    const project = parseArchProject(
      JSON.stringify({
        version: 2,
        name: 't',
        elements: [
          { id: 'a', type: 'SERVICE', name: 'A' },
          { id: 'b', type: 'DATABASE', name: 'B' },
        ],
        relations: [{ id: 'r1', type: 'SERVING', source: 'a', target: 'b' }],
        views: [
          {
            id: 'default',
            name: 'D',
            viewNodes: [
              { elementId: 'a', x: 0, y: 0 },
              { elementId: 'b', x: 100, y: 0 },
            ],
            viewEdges: [{ relationId: 'r1' }],
          },
        ],
        timeLayers: [
          {
            id: 'L1',
            label: 'L1',
            orderIndex: 1,
            elementDeltas: [{ op: 'patch', id: 'a', patch: { name: 'A1' } }],
            relationDeltas: [],
            viewPatches: {
              default: { viewNodePatches: [{ elementId: 'b', patch: { x: 200, y: 50 } }] },
            },
          },
        ],
      }),
    );
    const { merged, elementLineage } = composeTimeLayeredProject(project, 'L1');
    expect(merged.elements.find((e) => e.id === 'a')?.name).toBe('A1');
    const vnB = merged.views[0]!.viewNodes.find((v) => v.elementId === 'b');
    expect(vnB?.x).toBe(200);
    expect(vnB?.y).toBe(50);
    expect(elementLineage.get('a')?.kind).toBe('modified');
    expect(elementLineage.get('b')?.kind).toBe('modified');
  });

  it('fixture: 2027 layer deprecates b and keeps relation lineage', async () => {
    const raw = await readFile(fixturePath, 'utf8');
    const project = parseArchProject(raw);
    const { elementLineage, relationLineage } = composeTimeLayeredProject(project, '2027');
    expect(elementLineage.get('a')?.kind).toBe('modified');
    expect(elementLineage.get('b')?.kind).toBe('deprecated');
    expect(relationLineage.get('r1')?.kind).toBe('modified');
  });

  it('computePositionGhostNodes adds baseline anchor when a slice moves a baseline node', () => {
    const project = parseArchProject(
      JSON.stringify({
        version: 2,
        name: 't',
        elements: [
          { id: 'a', type: 'SERVICE', name: 'A' },
          { id: 'b', type: 'DATABASE', name: 'B' },
        ],
        relations: [],
        views: [
          {
            id: 'default',
            name: 'D',
            viewNodes: [
              { elementId: 'a', x: 0, y: 0 },
              { elementId: 'b', x: 100, y: 0 },
            ],
            viewEdges: [],
          },
        ],
        timeLayers: [
          {
            id: 'L1',
            label: 'L1',
            orderIndex: 1,
            elementDeltas: [],
            relationDeltas: [],
            viewPatches: {
              default: { viewNodePatches: [{ elementId: 'b', patch: { x: 200, y: 50 } }] },
            },
          },
        ],
      }),
    );
    const main = resolveRenderModelWithTimeLayers(project, 'default', 'L1');
    const ghosts = computePositionGhostNodes(project, 'default', main);
    const g = ghosts.find((x) => x.id === 'posghost:b');
    expect(g?.x).toBe(100);
    expect(g?.y).toBe(0);
  });

  it('computeCompareGhostDiagramSpec vs Base shows baseline layout under active slice', () => {
    const project = parseArchProject(
      JSON.stringify({
        version: 2,
        name: 't',
        elements: [
          { id: 'a', type: 'SERVICE', name: 'A' },
          { id: 'b', type: 'DATABASE', name: 'B' },
        ],
        relations: [],
        views: [
          {
            id: 'default',
            name: 'D',
            viewNodes: [
              { elementId: 'a', x: 0, y: 0 },
              { elementId: 'b', x: 100, y: 0 },
            ],
            viewEdges: [],
          },
        ],
        timeLayers: [
          {
            id: 'L1',
            label: 'L1',
            orderIndex: 1,
            elementDeltas: [],
            relationDeltas: [],
            viewPatches: {
              default: { viewNodePatches: [{ elementId: 'b', patch: { x: 400, y: 80 } }] },
            },
          },
        ],
      }),
    );
    const ghost = computeCompareGhostDiagramSpec(project, 'default', 'L1', 'base');
    expect(ghost).not.toBeNull();
    const bGhost = ghost!.nodes.find((n) => n.archElementId === 'b');
    expect(bGhost?.x).toBe(100);
    const main = resolveRenderModelWithTimeLayers(project, 'default', 'L1');
    const bMain = main.nodes.find((n) => n.archElementId === 'b');
    expect(bMain?.x).toBe(400);
  });

  it('resolveRenderModelWithTimeLayers annotates diagram nodes', async () => {
    const raw = await readFile(fixturePath, 'utf8');
    const project = parseArchProject(raw);
    const spec = resolveRenderModelWithTimeLayers(project, 'default', '2026-q3');
    const nodeA = spec.nodes.find((n) => n.archElementId === 'a');
    const nodeB = spec.nodes.find((n) => n.archElementId === 'b');
    expect(nodeA?.timeLayerVisual).toBe('emphasis');
    expect(nodeB?.timeLayerVisual).toBe('emphasis');
    expect(spec.edges[0]?.archRelationId).toBe('r1');
    expect(spec.edges[0]?.timeLayerVisual).toBe('emphasis');
  });

  it('visible:false excludes a slice from compose stack', () => {
    const project = parseArchProject(
      JSON.stringify({
        version: 2,
        name: 't',
        elements: [{ id: 'a', type: 'SERVICE', name: 'A' }],
        relations: [],
        views: [
          {
            id: 'default',
            name: 'D',
            viewNodes: [{ elementId: 'a', x: 0, y: 0 }],
            viewEdges: [],
          },
        ],
        timeLayers: [
          {
            id: 'L1',
            label: 'L1',
            orderIndex: 1,
            visible: false,
            elementDeltas: [{ op: 'patch', id: 'a', patch: { name: 'Hidden' } }],
            relationDeltas: [],
          },
          {
            id: 'L2',
            label: 'L2',
            orderIndex: 2,
            elementDeltas: [{ op: 'patch', id: 'a', patch: { name: 'Visible' } }],
            relationDeltas: [],
          },
        ],
      }),
    );
    const { merged } = composeTimeLayeredProject(project, 'L2');
    expect(merged.elements[0]?.name).toBe('Visible');
  });

  it('skipLayerIds excludes a slice from the stack', () => {
    const project = parseArchProject(
      JSON.stringify({
        version: 2,
        name: 't',
        elements: [{ id: 'a', type: 'SERVICE', name: 'A' }],
        relations: [],
        views: [
          {
            id: 'default',
            name: 'D',
            viewNodes: [{ elementId: 'a', x: 0, y: 0 }],
            viewEdges: [],
          },
        ],
        timeLayers: [
          {
            id: 'L1',
            label: 'L1',
            orderIndex: 1,
            elementDeltas: [{ op: 'patch', id: 'a', patch: { name: 'From L1' } }],
            relationDeltas: [],
          },
          {
            id: 'L2',
            label: 'L2',
            orderIndex: 2,
            elementDeltas: [{ op: 'patch', id: 'a', patch: { name: 'From L2' } }],
            relationDeltas: [],
          },
        ],
      }),
    );
    const { merged } = composeTimeLayeredProject(project, 'L2', { skipLayerIds: new Set(['L1']) });
    expect(merged.elements[0]?.name).toBe('From L2');
  });
});
