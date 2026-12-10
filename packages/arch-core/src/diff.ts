// SPDX-License-Identifier: AGPL-3.0-only
/** Diff counts of two archjson documents by id; `changed` = same id, different body. Isomorphic: no node APIs. */
import type { ArchProject } from './schema/index.js';

export type DiffCounts = { elements: number; relations: number; views: number };

export type DiffSummary = {
  added: DiffCounts;
  changed: DiffCounts;
  removed: DiffCounts;
};

/** Diff counts of two documents by id; `changed` = same id, different body. */
export function diffProjects(current: ArchProject | null, next: ArchProject): DiffSummary {
  const diff = <T extends { id: string }>(a: T[] | undefined, b: T[] | undefined): { added: number; changed: number; removed: number } => {
    const aMap = new Map((a ?? []).map((x) => [x.id, JSON.stringify(x)]));
    const bMap = new Map((b ?? []).map((x) => [x.id, JSON.stringify(x)]));
    let added = 0;
    let changed = 0;
    for (const [id, body] of bMap) {
      if (!aMap.has(id)) added++;
      else if (aMap.get(id) !== body) changed++;
    }
    let removed = 0;
    for (const id of aMap.keys()) if (!bMap.has(id)) removed++;
    return { added, changed, removed };
  };
  const e = diff(current?.elements, next.elements);
  const r = diff(current?.relations, next.relations);
  const v = diff(current?.views, next.views);
  return {
    added: { elements: e.added, relations: r.added, views: v.added },
    changed: { elements: e.changed, relations: r.changed, views: v.changed },
    removed: { elements: e.removed, relations: r.removed, views: v.removed },
  };
}
