// SPDX-License-Identifier: AGPL-3.0-only
import type { DiagramEdge, DiagramNode, DiagramSpec } from '../schema/diagram-spec.js';
import { NODE_HEIGHT, NODE_WIDTH } from './constants.js';

function randomId(prefix: string): string {
  return prefix + Date.now() + Math.random().toString(36).slice(2, 11);
}

export function addNode(
  spec: DiagramSpec,
  type: DiagramNode['type'],
  worldX: number,
  worldY: number,
): DiagramSpec {
  const node: DiagramNode = {
    id: randomId('n'),
    type,
    title: `New ${type}`,
    subtitle: 'edit me',
    x: worldX - NODE_WIDTH / 2,
    y: worldY - NODE_HEIGHT / 2,
  };
  return {
    ...spec,
    nodes: [...spec.nodes, node],
  };
}

export function removeNode(spec: DiagramSpec, nodeId: string): DiagramSpec {
  return {
    ...spec,
    nodes: spec.nodes.filter((n) => n.id !== nodeId),
    edges: spec.edges.filter((e) => e.source !== nodeId && e.target !== nodeId),
  };
}

export function updateNode(
  spec: DiagramSpec,
  nodeId: string,
  patch: Partial<Pick<DiagramNode, 'title' | 'subtitle' | 'type' | 'x' | 'y' | 'properties'>>,
): DiagramSpec {
  const nodes = spec.nodes.map((n) => (n.id === nodeId ? { ...n, ...patch } : n));
  return { ...spec, nodes };
}

export function removeEdge(spec: DiagramSpec, edgeId: string): DiagramSpec {
  return { ...spec, edges: spec.edges.filter((e) => e.id !== edgeId) };
}

export function clearDiagram(spec: DiagramSpec): DiagramSpec {
  return { nodes: [], edges: [] };
}

export function bringNodeToFront(spec: DiagramSpec, nodeId: string): DiagramSpec {
  const idx = spec.nodes.findIndex((n) => n.id === nodeId);
  if (idx < 0 || idx === spec.nodes.length - 1) return spec;
  const nodes = [...spec.nodes];
  const [n] = nodes.splice(idx, 1);
  nodes.push(n);
  return { ...spec, nodes };
}

export function deleteSelectedShapes(spec: DiagramSpec, selected: ReadonlySet<string>): DiagramSpec {
  if (selected.size === 0) return spec;
  const nodeIds = spec.nodes.filter((n) => selected.has(n.id)).map((n) => n.id);
  const edgeIds = spec.edges.filter((e) => selected.has(e.id)).map((e) => e.id);
  let next = spec;
  for (const id of nodeIds) next = removeNode(next, id);
  for (const id of edgeIds) next = removeEdge(next, id);
  return next;
}

export function addEdge(
  spec: DiagramSpec,
  sourceId: string,
  targetId: string,
  label: string,
  properties?: Record<string, string>,
  handles?: { sourceHandle?: string; targetHandle?: string },
): DiagramSpec {
  const hasSource = spec.nodes.some((n) => n.id === sourceId);
  const hasTarget = spec.nodes.some((n) => n.id === targetId);
  if (!hasSource) {
    throw new Error(`Cannot add edge: source node "${sourceId}" not found`);
  }
  if (!hasTarget) {
    throw new Error(`Cannot add edge: target node "${targetId}" not found`);
  }
  const edge: DiagramEdge = {
    id: randomId('e'),
    source: sourceId,
    target: targetId,
    label,
    ...(properties && Object.keys(properties).length > 0 ? { properties } : {}),
  };
  if (handles?.sourceHandle) edge.sourceHandle = handles.sourceHandle;
  if (handles?.targetHandle) edge.targetHandle = handles.targetHandle;
  return {
    ...spec,
    edges: [...spec.edges, edge],
  };
}
