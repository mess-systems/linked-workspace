// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Shared change-diff logic (L-07): signature-based diff of two collections by
 * id. Used by the agent draft banner (RenderView) and by the save-history diff
 * (ArchProject snapshots). Pure — unit-tested without a DOM.
 */
import type { ArchElement, ArchProject, ArchRelation, RenderEdge, RenderNode, RenderView } from '@linked-workspace/arch-core';

/** Fields that make a render node "changed" when they differ. */
export function nodeSignature(n: RenderNode): string {
  return JSON.stringify({
    x: n.x,
    y: n.y,
    width: n.width ?? null,
    height: n.height ?? null,
    title: n.title,
    subtitle: n.subtitle ?? null,
    type: n.type,
    kind: n.kind ?? null,
  });
}

/** Fields that make a render edge "changed" when they differ. */
export function edgeSignature(e: RenderEdge): string {
  return JSON.stringify({
    source: e.source,
    target: e.target,
    label: e.label ?? null,
    flow: e.flow ?? null,
    relationType: e.relationType ?? null,
    routingMode: e.routingMode ?? null,
  });
}

export type IdDiff<T> = { added: T[]; changed: T[]; removed: T[] };

/** Diff two id-keyed collections by signature: added / changed / removed. */
export function diffById<T>(prev: Map<string, T>, next: Map<string, T>, sig: (v: T) => string): IdDiff<T> {
  const added: T[] = [];
  const changed: T[] = [];
  const removed: T[] = [];
  for (const [id, nv] of next) {
    const pv = prev.get(id);
    if (!pv) added.push(nv);
    else if (sig(pv) !== sig(nv)) changed.push(nv);
  }
  for (const [id, pv] of prev) {
    if (!next.has(id)) removed.push(pv);
  }
  return { added, changed, removed };
}

/** Diff two render views (nodes + edges) — used by the draft banner. */
export function diffRenderViews(current: RenderView, proposal: RenderView): {
  nodes: IdDiff<RenderNode>;
  edges: IdDiff<RenderEdge>;
} {
  return {
    nodes: diffById(
      new Map(current.nodes.map((n) => [n.id, n])),
      new Map(proposal.nodes.map((n) => [n.id, n])),
      nodeSignature,
    ),
    edges: diffById(
      new Map(current.edges.map((e) => [e.id, e])),
      new Map(proposal.edges.map((e) => [e.id, e])),
      edgeSignature,
    ),
  };
}

function elementSignature(e: ArchElement): string {
  return JSON.stringify({ ...e, id: undefined });
}

function relationSignature(r: ArchRelation): string {
  return JSON.stringify({ ...r, id: undefined });
}

export type ProjectDiff = {
  elements: IdDiff<ArchElement>;
  relations: IdDiff<ArchRelation>;
};

/** Diff two project snapshots (save-history expand, L-07). */
export function diffArchProjects(prev: ArchProject, next: ArchProject): ProjectDiff {
  return {
    elements: diffById(
      new Map(prev.elements.map((e) => [e.id, e])),
      new Map(next.elements.map((e) => [e.id, e])),
      elementSignature,
    ),
    relations: diffById(
      new Map(prev.relations.map((r) => [r.id, r])),
      new Map(next.relations.map((r) => [r.id, r])),
      relationSignature,
    ),
  };
}
