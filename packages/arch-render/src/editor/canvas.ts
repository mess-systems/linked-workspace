// SPDX-License-Identifier: AGPL-3.0-only
import type { ArchProject } from '@linked-workspace/arch-core';
import type { RenderView } from '@linked-workspace/arch-core';
import { findView, resolveProfile, type CanvasTheme, type PresentationProfile } from '@linked-workspace/arch-core';
import { drawEdge } from './edges.js';
import { drawGrid } from './grid.js';
import { drawLegend } from './legend.js';
import { lodForScale, type DrawLod } from './lod.js';
import { drawNode } from './nodes.js';
import type { PackIconContext } from './icon-packs.js';
import { resolveRenderModel } from './render-view.js';
import { resolveRenderModelWithTimeLayers } from './time-layer-resolve.js';
import { resolvePresentation } from './theme.js';
import type { Viewport } from './viewport.js';
import { duplicateOffsetMap } from './edge-geometry.js';

/** Render options that carry the resolved presentation (lw-chg-032 P7.4). */
export type RenderPresentationOptions = {
  /**
   * Effective theme tokens for this render pass. When omitted, the theme
   * resolves from the profile's `theme` tokens over the built-in light
   * defaults (headless/export default). The live UI passes the theme resolved
   * from the document CSS tokens, so the light/dark toggle keeps working.
   */
  theme?: CanvasTheme;
  /**
   * Presentation profile of the view (edge flow styles resolve through it,
   * P7.5). When omitted, the built-in default profile applies.
   */
  profile?: PresentationProfile;
};

/**
 * Convenience wrapper: resolve `project + viewId` to a `RenderView` and
 * forward to {@link renderDiagram}. The `viewId` defaults to `'default'`.
 * The view's presentation profile is resolved from the project unless the
 * caller passes one explicitly.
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
  } & RenderPresentationOptions,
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
  let profile = options?.profile;
  if (profile === undefined) {
    let profileId: string | undefined;
    try {
      profileId = findView(project, viewId).profileId;
    } catch {
      /* unknown view id: fall back to the default profile */
    }
    profile = resolveProfile(project.presentationProfiles, profileId);
  }
  renderDiagram(ctx, canvasWidth, canvasHeight, spec, viewport, selectedIds, { ...options, profile });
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
  } & RenderPresentationOptions,
): void {
  const showGrid = options?.showGrid ?? true;
  const ghost = options?.ghostUnderlay;
  const posGhosts = options?.positionGhosts;
  const lod = options?.lod ?? lodForScale(viewport.scale);
  // lw-chg-032 P7.4 (ADR-022 step 4): the resolved presentation arrives by
  // argument; no global theme singleton is read anywhere in the pipeline.
  const pres = resolvePresentation({ theme: options?.theme, profile: options?.profile });

  ctx.fillStyle = pres.theme.bgCanvas;
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  if (showGrid && lod !== 'simple') {
    drawGrid(ctx, canvasWidth, canvasHeight, viewport, pres);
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
        pres,
        lod,
        0,
      );
    }
    for (const node of gNodes) {
      drawNode(ctx, { ...node, timeLayerVisual: 'ghost' }, viewport, false, pres, lod, options?.packIcons);
    }
  }

  if (posGhosts && posGhosts.length > 0) {
    for (const node of posGhosts) {
      drawNode(ctx, { ...node, timeLayerVisual: 'ghost' }, viewport, false, pres, lod, options?.packIcons);
    }
  }

  const nodes = spec.nodes ?? [];
  const edges = spec.edges ?? [];
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const offsets = duplicateOffsetMap(edges);

  // Z-order: container/GROUPING frames first (background), then edges, then
  // regular nodes on top. Without this, container fills paint over edges
  // between nodes inside the container and they become invisible.
  const isContainerFrame = (n: (typeof nodes)[number]): boolean =>
    n.type === 'GROUPING';

  for (const node of nodes) {
    if (!isContainerFrame(node)) continue;
    drawNode(ctx, node, viewport, selectedIds.has(node.id), pres, lod, options?.packIcons);
  }

  for (const edge of edges) {
    drawEdge(ctx, edge, nodeById, viewport, selectedIds.has(edge.id), pres, lod, offsets.get(edge.id) ?? 0);
  }

  for (const node of nodes) {
    if (isContainerFrame(node)) continue;
    drawNode(ctx, node, viewport, selectedIds.has(node.id), pres, lod, options?.packIcons);
  }

  if (options?.showLegend && lod === 'full') {
    drawLegend(ctx, canvasWidth, canvasHeight, spec, pres);
  }
}
