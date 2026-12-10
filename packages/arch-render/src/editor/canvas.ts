// SPDX-License-Identifier: AGPL-3.0-only
import type { ArchProject } from '@linked-workspace/arch-core';
import type { RenderView } from '@linked-workspace/arch-core';
import { drawEdge } from './edges.js';
import { drawGrid } from './grid.js';
import { drawLegend } from './legend.js';
import { lodForScale, type DrawLod } from './lod.js';
import { drawNode } from './nodes.js';
import type { PackIconContext } from './icon-packs.js';
import { resolveRenderModel } from './render-view.js';
import { resolveRenderModelWithTimeLayers } from './time-layer-resolve.js';
import type { Viewport } from './viewport.js';
import { duplicateOffsetMap } from './edge-geometry.js';
import { getCanvasTheme } from './theme.js';

/**
 * Convenience wrapper: resolve `project + viewId` to a `RenderView` and
 * forward to {@link renderDiagram}. The `viewId` defaults to `'default'`.
 */
export function renderProjectView(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  project: ArchProject,
  viewId: string | undefined,
  viewport: Viewport,
  selectedIds: ReadonlySet<string>,
  options?: {
    showGrid?: boolean;
    /** Auto-generated legend panel (element types + edge flows in use). */
    showLegend?: boolean;
    /** When set and not `'base'`, composes `project.timeLayers` before resolving the view. */
    timeLayer?: {
      activeLayerId: 'base' | string;
      skipLayerIds?: ReadonlySet<string>;
    };
  },
): void {
  const spec =
    options?.timeLayer &&
    options.timeLayer.activeLayerId !== 'base' &&
    project.timeLayers &&
    project.timeLayers.length > 0
      ? resolveRenderModelWithTimeLayers(project, viewId, options.timeLayer.activeLayerId, {
          skipLayerIds: options.timeLayer.skipLayerIds,
        })
      : resolveRenderModel(
          project,
          viewId,
          project.timeLayers?.length ? { activeTimeLayerId: 'base' } : undefined,
        );
  renderDiagram(ctx, canvasWidth, canvasHeight, spec, viewport, selectedIds, options);
}

export function renderDiagram(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  spec: RenderView,
  viewport: Viewport,
  selectedIds: ReadonlySet<string>,
  options?: {
    showGrid?: boolean;
    /** Auto-generated legend panel (element types + edge flows in use). */
    showLegend?: boolean;
    ghostUnderlay?: RenderView | null;
    /** Baseline-layout ghosts for moved/resized baseline elements (compare off). */
    positionGhosts?: RenderView['nodes'] | null;
    /** Override auto LOD (export always wants `'full'`). */
    lod?: DrawLod;
    /** lw-chg-020: icon-pack context (validated packs + decoded SVG images). */
    packIcons?: PackIconContext;
  },
): void {
  const showGrid = options?.showGrid ?? true;
  const ghost = options?.ghostUnderlay;
  const posGhosts = options?.positionGhosts;
  const lod = options?.lod ?? lodForScale(viewport.scale);

  ctx.fillStyle = getCanvasTheme().bgCanvas;
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  if (showGrid && lod !== 'simple') {
    drawGrid(ctx, canvasWidth, canvasHeight, viewport);
  }

  if (ghost && (ghost.nodes?.length || ghost.edges?.length)) {
    const gNodes = ghost.nodes ?? [];
    const gEdges = ghost.edges ?? [];
    const gById = new Map(gNodes.map((n) => [n.id, n]));
    for (const edge of gEdges) {
      drawEdge(
        ctx,
        { ...edge, timeLayerVisual: 'ghost' },
        gById,
        viewport,
        false,
        lod,
        0,
      );
    }
    for (const node of gNodes) {
      drawNode(ctx, { ...node, timeLayerVisual: 'ghost' }, viewport, false, lod, options?.packIcons);
    }
  }

  if (posGhosts && posGhosts.length > 0) {
    for (const node of posGhosts) {
      drawNode(ctx, { ...node, timeLayerVisual: 'ghost' }, viewport, false, lod, options?.packIcons);
    }
  }

  const nodes = spec.nodes ?? [];
  const edges = spec.edges ?? [];
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const offsets = duplicateOffsetMap(edges);

  for (const edge of edges) {
    drawEdge(ctx, edge, nodeById, viewport, selectedIds.has(edge.id), lod, offsets.get(edge.id) ?? 0);
  }

  for (const node of nodes) {
    drawNode(ctx, node, viewport, selectedIds.has(node.id), lod, options?.packIcons);
  }

  if (options?.showLegend && lod === 'full') {
    drawLegend(ctx, canvasWidth, canvasHeight, spec);
  }
}
