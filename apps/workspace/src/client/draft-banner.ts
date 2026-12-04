// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Agent draft banner: real change count between the current active view and
 * the unapplied proposal, plus the "Changes only" ghost filter. Pure logic —
 * unit-tested without a DOM.
 */
import type { RenderEdge, RenderNode, RenderView } from '@linked-workspace/arch-core';
import { diffRenderViews, edgeSignature, nodeSignature } from './ui/change-diff.js';

/**
 * Number of changes between the current view and the proposal:
 * added + removed + changed nodes and edges (each counts as one change).
 */
export function countProposalChanges(current: RenderView, proposal: RenderView): number {
  const d = diffRenderViews(current, proposal);
  return d.nodes.added.length + d.nodes.changed.length + d.nodes.removed.length +
    d.edges.added.length + d.edges.changed.length + d.edges.removed.length;
}

/**
 * "Changes only" filter: keep only proposal elements that are new or changed
 * relative to the current view (removed elements are not in the proposal).
 */
export function filterProposalToChanges(current: RenderView, proposal: RenderView): RenderView {
  const d = diffRenderViews(current, proposal);
  const keepNodes = new Set([...d.nodes.added, ...d.nodes.changed].map((n) => n.id));
  const keepEdges = new Set([...d.edges.added, ...d.edges.changed].map((e) => e.id));
  return {
    nodes: proposal.nodes.filter((n) => keepNodes.has(n.id)),
    edges: proposal.edges.filter((e) => keepEdges.has(e.id)),
  };
}

/** Interpolate `{placeholder}` vars into an i18n template string. */
export function formatDraftBanner(count: number, template: string): string {
  return template.replace(/\{(\w+)\}/g, (_m, key) => (key === 'count' ? String(count) : `{${key}}`));
}
