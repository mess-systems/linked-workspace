// SPDX-License-Identifier: AGPL-3.0-only
import { z } from 'zod/v4';
import type { ArchProject } from './arch-project.js';

const text = z.string().min(1);
export const requirementModuleSchema = z.object({
  module: text,
  bind: z.array(text).min(1),
  items: z.array(z.object({
    requirementId: z.string().regex(/^T-[A-Z0-9]+-\d+$/),
    title: text, level: text, status: text, link: text,
    mode: z.enum(['inherit', 'refine', 'waive']),
    by: text.optional(), reason: text.optional(), owner: text.optional(), review: text.optional(),
  })).min(1),
});
export type RequirementModule = z.infer<typeof requirementModuleSchema>;

// Stable identity is the upstream ID. Module provenance belongs to the
// attachment so two sets can bind the same requirement independently.
export function bindRequirements(project: ArchProject, input: RequirementModule) {
  const { module, bind, items } = requirementModuleSchema.parse(input);
  const draft = structuredClone(project);
  const ids = new Set(draft.elements.map(e => e.id));
  const unknown = bind.filter(id => !ids.has(id));
  if (unknown.length) throw new Error('Unknown binding: ' + unknown.join(', '));
  for (const item of items) {
    const { title, ...fields } = item;
    if (item.mode === 'waive' && !(item.reason && item.owner && item.review)) throw new Error('Incomplete waiver: ' + item.requirementId);
    if (item.mode === 'refine' && !item.by) throw new Error('Missing refinement: ' + item.requirementId);
    let el = draft.elements.find(e => e.type === 'REQUIREMENT' && e.properties?.requirementId === item.requirementId);
    if (!el) {
      const id = 'req-' + item.requirementId;
      if (ids.has(id)) throw new Error('Element ID conflict: ' + id);
      el = { id, type: 'REQUIREMENT', name: title };
      draft.elements.push(el);
      ids.add(id);
    }
    el.name = title;
    const props = { ...el.properties };
    for (const k of ['by', 'reason', 'owner', 'review']) delete props[k];
    el.properties = { ...props, ...fields };
    for (const source of bind) {
      if (draft.relations.some(r => r.source === source && r.target === el.id &&
        r.type === 'AGGREGATION' && r.properties?.module === module)) continue;
      const id = ['binding', source, el.id, module].map(encodeURIComponent).join(':');
      draft.relations.push({ id, source, target: el.id, type: 'AGGREGATION', properties: { module } });
      for (const view of draft.views) {
        const placed = new Set(view.viewNodes.map(n => n.elementId));
        if (placed.has(source) && placed.has(el.id)) view.viewEdges.push({ relationId: id });
      }
    }
  }
  return draft;
}
