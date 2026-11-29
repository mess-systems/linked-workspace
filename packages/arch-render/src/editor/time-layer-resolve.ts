// SPDX-License-Identifier: AGPL-3.0-only
import type { ArchProject } from '../schema/arch-project.js';
import { findView } from '../schema/arch-project.js';
import type { TimeLayerLineageEntry } from '../schema/compose-time-layers.js';
import { composeTimeLayeredProject, sortTimeLayers } from '../schema/compose-time-layers.js';
import type { DiagramEdge, DiagramNode, DiagramSpec } from '../schema/diagram-spec.js';
import { NODE_HEIGHT, NODE_WIDTH } from './constants.js';
import { resolveRenderModel, resolveRenderModelForView } from './render-view.js';

export type { ComposeTimeLayersOptions } from '../schema/compose-time-layers.js';

function lineageToVisual(kind: TimeLayerLineageEntry['kind']): 'emphasis' | 'muted' | 'deprecated' {
  if (kind === 'deprecated') return 'deprecated';
  if (kind === 'inherited') return 'muted';
  return 'emphasis';
}

function annotateDiagramSpecWithLineage(
  spec: DiagramSpec,
  elementLineage: Map<string, TimeLayerLineageEntry>,
  relationLineage: Map<string, TimeLayerLineageEntry>,
): DiagramSpec {
  const nodes: DiagramNode[] = spec.nodes.map((n) => {
    const elId = n.archElementId;
    if (!elId) return n;
    const lin = elementLineage.get(elId);
    if (!lin) return n;
    return { ...n, timeLayerVisual: lineageToVisual(lin.kind) };
  });
  const edges: DiagramEdge[] = spec.edges.map((e) => {
    const relId = e.archRelationId;
    if (!relId) return e;
    const lin = relationLineage.get(relId);
    if (!lin) return e;
    return { ...e, timeLayerVisual: lineageToVisual(lin.kind) };
  });
  return { nodes, edges };
}

/**
 * Resolves one view to a flat {@link DiagramSpec}, composing optional `timeLayers`
 * when `activeLayerId` is not `'base'`.
 */
export function resolveRenderModelWithTimeLayers(
  project: ArchProject,
  viewId: string | undefined,
  activeLayerId: 'base' | string,
  options?: import('../schema/compose-time-layers.js').ComposeTimeLayersOptions,
): DiagramSpec {
  if (activeLayerId === 'base' || !(project.timeLayers && project.timeLayers.length > 0)) {
    const view = findView(project, viewId);
    const baseFilter =
      activeLayerId === 'base' && project.timeLayers && project.timeLayers.length > 0
        ? { activeTimeLayerId: 'base' as const }
        : undefined;
    return resolveRenderModelForView(project, view, baseFilter);
  }

  const { merged, elementLineage, relationLineage } = composeTimeLayeredProject(
    project,
    activeLayerId,
    options,
  );
  const view = findView(merged, viewId);
  const spec = resolveRenderModelForView(merged, view, { activeTimeLayerId: activeLayerId });
  return annotateDiagramSpecWithLineage(spec, elementLineage, relationLineage);
}

/**
 * Diagram for the compare reference (pure base, or composed up to the previous time layer)
 * when {@link compareMode} is not `none` and the active slice is not `base`.
 * Intended as an underlay drawn before the active slice; use `timeLayerVisual: 'ghost'` at draw time.
 */
const POS_EPS = 0.5;

function approxEq(a: number, b: number, eps = POS_EPS): boolean {
  return Math.abs(a - b) <= eps;
}

/**
 * For each baseline element whose resolved layout on the active slice differs from the
 * baseline view layout, emit a non-interactive ghost node at the baseline box.
 * Skipped when a full compare underlay is active (that layer already shows reference positions).
 */
export function computePositionGhostNodes(
  project: ArchProject,
  viewId: string | undefined,
  activeSpec: DiagramSpec,
): DiagramNode[] {
  const baseOpts = project.timeLayers?.length ? { activeTimeLayerId: 'base' as const } : undefined;
  const baseSpec = resolveRenderModel(project, viewId, baseOpts);
  const baseBySem = new Map<string, DiagramNode>();
  for (const b of baseSpec.nodes) {
    const sem = b.archElementId ?? b.id;
    baseBySem.set(sem, b);
  }
  const baselineIds = new Set(project.elements.map((e) => e.id));
  const out: DiagramNode[] = [];
  for (const n of activeSpec.nodes) {
    const sem = n.archElementId ?? n.id;
    if (!baselineIds.has(sem)) continue;
    const baseNode = baseBySem.get(sem);
    if (!baseNode) continue;
    const bw = baseNode.width ?? NODE_WIDTH;
    const bh = baseNode.height ?? NODE_HEIGHT;
    const nw = n.width ?? NODE_WIDTH;
    const nh = n.height ?? NODE_HEIGHT;
    if (
      approxEq(n.x, baseNode.x) &&
      approxEq(n.y, baseNode.y) &&
      approxEq(nw, bw) &&
      approxEq(nh, bh)
    ) {
      continue;
    }
    out.push({
      ...baseNode,
      id: `posghost:${sem}`,
      x: baseNode.x,
      y: baseNode.y,
      width: baseNode.width,
      height: baseNode.height,
      title: baseNode.title || ' ',
      subtitle: baseNode.subtitle ?? '',
      archElementId: undefined,
      timeLayerVisual: 'ghost',
    });
  }
  return out;
}

export function computeCompareGhostDiagramSpec(
  project: ArchProject,
  viewId: string | undefined,
  activeLayerId: 'base' | string,
  compareMode: 'none' | 'base' | 'previous',
  options?: import('../schema/compose-time-layers.js').ComposeTimeLayersOptions,
): DiagramSpec | null {
  if (compareMode === 'none' || activeLayerId === 'base') return null;
  const tls = project.timeLayers;
  if (!tls?.length) return null;
  const sorted = sortTimeLayers(tls);
  const idx = sorted.findIndex((l) => l.id === activeLayerId);
  if (idx < 0) return null;
  const refLayerId = compareMode === 'base' ? 'base' : idx > 0 ? sorted[idx - 1]!.id : 'base';
  try {
    if (refLayerId === 'base') {
      const baseOpts = project.timeLayers?.length ? { activeTimeLayerId: 'base' as const } : undefined;
      return resolveRenderModel(project, viewId, baseOpts);
    }
    return resolveRenderModelWithTimeLayers(project, viewId, refLayerId, options);
  } catch {
    return null;
  }
}

/** Lineage for inspector / compare UI (semantic ids). */
export function lineageMapsForActiveLayer(
  project: ArchProject,
  activeLayerId: 'base' | string,
  options?: import('../schema/compose-time-layers.js').ComposeTimeLayersOptions,
): {
  elementLineage: Map<string, TimeLayerLineageEntry>;
  relationLineage: Map<string, TimeLayerLineageEntry>;
} {
  if (activeLayerId === 'base' || !(project.timeLayers && project.timeLayers.length > 0)) {
    const elementLineage = new Map<string, TimeLayerLineageEntry>();
    const relationLineage = new Map<string, TimeLayerLineageEntry>();
    for (const e of project.elements) {
      elementLineage.set(e.id, { kind: 'inherited', sourceLayerId: null });
    }
    for (const r of project.relations) {
      relationLineage.set(r.id, { kind: 'inherited', sourceLayerId: null });
    }
    return { elementLineage, relationLineage };
  }
  const { elementLineage, relationLineage } = composeTimeLayeredProject(project, activeLayerId, options);
  return { elementLineage, relationLineage };
}
