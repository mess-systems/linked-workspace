// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Rebuild an ArchProject (or one view of a multi-view project) from a
 * canvas_snapshot result (lw-chg-013 AC-2).
 */
import {
  parseArchProjectValue,
  type ArchElement,
  type ArchProject,
  type ArchRelation,
  type ArchView,
  type ViewEdge,
  type ViewNode,
} from '@linked-workspace/arch-core';

export type SnapshotElement = {
  id: string;
  type: string;
  name: string;
  description?: string;
  documentation?: string;
  tags?: string[];
  properties?: Record<string, string>;
};

export type SnapshotRelation = {
  id: string;
  type: string;
  source: string;
  target: string;
  label?: string;
  properties?: Record<string, string>;
};

export type SnapshotLayoutEntry = {
  ref: string;
  x: number;
  y: number;
  w?: number;
  h?: number;
  container?: string;
};

export type SnapshotView = {
  id: string;
  name: string;
  description?: string;
  style?: number;
  edgeRouting?: string;
  containers?: ArchView['containers'];
  compositeSymbols?: ArchView['compositeSymbols'];
  presentationDefaults?: ArchView['presentationDefaults'];
  aspectPresentation?: ArchProject['aspectPresentation'];
  viewNodes?: ViewNode[];
  viewEdges?: ViewEdge[];
};

export type CanvasSnapshot = {
  modelId: string;
  viewId: string;
  revision: string;
  elements?: SnapshotElement[];
  relations?: SnapshotRelation[];
  layout?: SnapshotLayoutEntry[];
  view?: SnapshotView;
  /** Project-level presentation defaults (when include has view). */
  presentationDefaults?: ArchProject['presentationDefaults'];
  aspectPresentation?: ArchProject['aspectPresentation'];
  catalog?: { elements: { type: string; label: string; layer: string }[]; relations: { type: string; label: string }[]; describe: string };
  operations?: string[];
  pendingProposals?: unknown[];
};

function viewNodesFromSnapshot(snapshot: CanvasSnapshot): ViewNode[] {
  if (snapshot.view?.viewNodes && snapshot.view.viewNodes.length > 0) {
    return snapshot.view.viewNodes;
  }
  return (snapshot.layout ?? []).map((l) => ({
    elementId: l.ref,
    x: l.x,
    y: l.y,
    ...(l.w !== undefined ? { width: l.w } : {}),
    ...(l.h !== undefined ? { height: l.h } : {}),
  }));
}

function rebuildView(snapshot: CanvasSnapshot): ArchView {
  const meta = snapshot.view;
  return {
    id: meta?.id ?? snapshot.viewId,
    name: meta?.name ?? snapshot.viewId,
    ...(meta?.description !== undefined ? { description: meta.description } : {}),
    ...(meta?.style !== undefined ? { style: meta.style as ArchView['style'] } : {}),
    ...(meta?.edgeRouting !== undefined ? { edgeRouting: meta.edgeRouting as ArchView['edgeRouting'] } : {}),
    ...(meta?.containers !== undefined ? { containers: meta.containers } : {}),
    ...(meta?.compositeSymbols !== undefined ? { compositeSymbols: meta.compositeSymbols } : {}),
    ...(meta?.presentationDefaults !== undefined ? { presentationDefaults: meta.presentationDefaults } : {}),
    viewNodes: viewNodesFromSnapshot(snapshot),
    viewEdges: meta?.viewEdges ?? [],
  };
}

/**
 * Rebuild a document from a full snapshot.
 * - Single-view (or no base): returns a new project with that one view.
 * - Multi-view with `base`: replaces the snapshotted view in the base project
 *   and refreshes elements/relations from the snapshot.
 */
export function snapshotToArchjson(snapshot: CanvasSnapshot, base?: ArchProject): ArchProject {
  if (!snapshot.elements || !snapshot.relations) {
    throw new Error('snapshotToArchjson requires elements and relations (full snapshot or include those keys)');
  }
  const elements = snapshot.elements as ArchElement[];
  const relations = snapshot.relations as ArchRelation[];
  const view = rebuildView(snapshot);
  const name = base?.name ?? snapshot.modelId;
  const aspectPresentation = snapshot.aspectPresentation ?? base?.aspectPresentation;
  const presentationDefaults = snapshot.presentationDefaults ?? base?.presentationDefaults;

  if (base && base.views.length > 1) {
    const views = base.views.map((v) => (v.id === view.id ? view : v));
    if (!views.some((v) => v.id === view.id)) views.push(view);
    return parseArchProjectValue({
      name: base.name,
      ...(presentationDefaults !== undefined ? { presentationDefaults } : {}),
      ...(aspectPresentation !== undefined ? { aspectPresentation } : {}),
      ...(base.timeLayers !== undefined ? { timeLayers: base.timeLayers } : {}),
      elements,
      relations,
      views,
    });
  }

  return parseArchProjectValue({
    name,
    ...(presentationDefaults !== undefined ? { presentationDefaults } : {}),
    ...(aspectPresentation !== undefined ? { aspectPresentation } : {}),
    elements,
    relations,
    views: [view],
  });
}
