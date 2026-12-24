// SPDX-License-Identifier: AGPL-3.0-only
import type { ArchElement, ArchProject, ArchView, ViewNode } from './arch-project.js';

// [impl->req~LW-FR-MDL-003~1] Validate once in dependency order. Shared subgroups
// are legal. Only a back edge into the current path is a cycle.
export function groupingError(elements: ArchElement[]) {
  const byId = new Map(elements.map(e => [e.id, e]));
  const done = new Set<string>();
  const active = new Set<string>();
  for (const root of elements) {
    if (!root.memberIds || done.has(root.id)) continue;
    const stack = [root];
    while (stack.length) {
      const e = stack.pop()!;
      if (done.has(e.id)) continue;
      if (active.delete(e.id)) {
        done.add(e.id);
        continue;
      }
      if (!e.memberIds) continue;
      if (e.type !== 'GROUPING') return { code: 'INVALID_GROUP', id: e.id };
      if (new Set(e.memberIds).size !== e.memberIds.length) return { code: 'DUPLICATE_MEMBER', id: e.id };
      active.add(e.id);
      stack.push(e);
      for (const id of e.memberIds) {
        if (active.has(id)) return { code: 'GROUPING_CYCLE', id };
        const child = byId.get(id);
        if (!child) return { code: 'UNKNOWN_MEMBER', id };
        stack.push(child);
      }
    }
  }
  return null;
}

export type RequirementSource = { groupingId?: string; grouping?: string; module?: string };
export type EffectiveRequirement = {
  id: string; name: string; type: string; properties?: Record<string, string>;
  sources: RequirementSource[];
};

export function effectiveRequirements(project: ArchProject, elementId: string): EffectiveRequirement[] {
  const byId = new Map(project.elements.map(e => [e.id, e]));
  const parents = new Map<string, string[]>();
  for (const e of project.elements) {
    for (const member of e.memberIds ?? []) {
      const ids = parents.get(member) ?? [];
      ids.push(e.id);
      parents.set(member, ids);
    }
  }
  const ancestors = new Set([elementId]);
  for (const id of ancestors) for (const parent of parents.get(id) ?? []) ancestors.add(parent);
  const result = new Map<string, EffectiveRequirement>();
  for (const rel of project.relations) {
    if (rel.type !== 'AGGREGATION' || !ancestors.has(rel.source)) continue;
    const target = byId.get(rel.target);
    if (!target || !['REQUIREMENT', 'PRINCIPLE'].includes(target.type)) continue;
    const { id, name, type, properties } = target;
    const item: EffectiveRequirement = result.get(id) ?? { id, name, type, properties, sources: [] };
    const source: RequirementSource = rel.source === elementId ? {} :
      { groupingId: rel.source, grouping: byId.get(rel.source)?.name };
    if (rel.properties?.module) source.module = rel.properties.module;
    if (!item.sources.some(s => s.groupingId === source.groupingId && s.module === source.module)) {
      item.sources.push(source);
    }
    result.set(id, item);
  }
  return [...result.values()];
}

// Infer frames from visible members bottom-up. Explicit geometry always wins.
export function withGroupFrames(project: ArchProject, view: ArchView): ViewNode[] {
  const placed = new Map(view.viewNodes.map(n => [n.elementId, n]));
  const groups = project.elements.filter(e => e.type === 'GROUPING' && e.memberIds?.length);
  const inferred: ViewNode[] = [];
  const pending = new Set(groups.filter(e => !placed.has(e.id)).map(e => e.id));
  while (pending.size) {
    const size = pending.size;
    for (const group of groups) {
      if (!pending.has(group.id) || group.memberIds!.some(id => pending.has(id))) continue;
      pending.delete(group.id);
      const nodes = group.memberIds!.flatMap(id => placed.get(id) ?? []);
      if (!nodes.length) continue;
      const x = Math.min(...nodes.map(n => n.x)) - 24;
      const y = Math.min(...nodes.map(n => n.y)) - 48;
      const width = Math.max(...nodes.map(n => n.x + (n.width ?? 180))) + 24 - x;
      const height = Math.max(...nodes.map(n => n.y + (n.height ?? 80))) + 24 - y;
      const node = { elementId: group.id, x, y, width, height };
      placed.set(group.id, node);
      inferred.push(node);
    }
    if (size === pending.size) break;
  }
  return [...inferred.reverse(), ...view.viewNodes];
}
